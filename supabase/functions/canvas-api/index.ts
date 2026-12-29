import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const fail = (m: string): never => { throw new Error(m); };
const now = () => new Date().toISOString();
const uid = (p: string) => p + "-" + crypto.randomUUID().slice(0, 8);
const clean = (v: any) => String(v ?? "").trim();
async function rows(table: string, query: any = (q: any) => q) {
  const { data, error } = await query(db.from(table).select("*"));
  if (error) throw error;
  return data || [];
}
async function one(table: string, query: any) {
  const { data, error } = await query(db.from(table).select("*")).maybeSingle();
  if (error) throw error;
  return data;
}
async function insert(table: string, value: any) {
  const { data, error } = await db.from(table).insert(value).select("*").single();
  if (error) throw error;
  return data;
}
async function patch(table: string, id: string, value: any, key = "id") {
  const { data, error } = await db.from(table).update(value).eq(key, id).select("*").maybeSingle();
  if (error) throw error;
  return data;
}
async function remove(table: string, id: string, key = "id") {
  const { error } = await db.from(table).delete().eq(key, id);
  if (error) throw error;
}
function b64(bytes: Uint8Array) {
  let s = ""; bytes.forEach(x => s += String.fromCharCode(x)); return btoa(s);
}
function unb64(s: string) {
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" }, key, 256);
  return "pbkdf2$310000$" + b64(salt) + "$" + b64(new Uint8Array(bits));
}
async function verifyPassword(password: string, encoded: string) {
  try {
    const [kind, iter, saltText, hashText] = encoded.split("$");
    if (kind !== "pbkdf2") return false;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(saltText), iterations: Number(iter), hash: "SHA-256" }, key, 256);
    const a = new Uint8Array(bits), b = unb64(hashText);
    if (a.length !== b.length) return false;
    let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  } catch { return false; }
}
async function tokenHash(token: string) {
  return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
}
async function makeSession(user: any) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))) + "." + crypto.randomUUID();
  await insert("canvas_sessions", { token_hash: await tokenHash(token), user_id: user.id, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
  return { token, nombre: user.full_name, usuario: user.username, grupo: user.group_name, rol: user.role, email: user.email || "", isTecnologia: !!user.is_technology, isIBGeneralDirector: !!user.is_ib_general_director, programCode: user.program_code || "pastoral" };
}
async function authenticate(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) fail("Tu sesión ha caducado. Inicia sesión nuevamente.");
  const h = await tokenHash(token);
  const sess = await one("canvas_sessions", q => q.eq("token_hash", h).gt("expires_at", now()));
  if (!sess) fail("Tu sesión ha caducado. Inicia sesión nuevamente.");
  const user = await one("app_users", q => q.eq("id", sess.user_id));
  if (!user || user.status !== "Activo") fail("La cuenta no está activa.");
  return user;
}
const isTechnology = (u: any) => !!u.is_technology;
const isIBGeneralDirector = (u: any) => !!u?.is_ib_general_director;
const isIBDirector = (u: any) => u?.role === "ib_director" && !isIBGeneralDirector(u);
const isDir = (u: any) => ["rector", "decano", "secretaria", "ib_director"].includes(u.role) || isTechnology(u);
const isStaff = (u: any) => isDir(u) || isIBDirector(u) || u.role === "profesor";
function requireDir(u: any) { if (!isDir(u)) fail("Esta acción requiere permisos de dirección."); }
function requireStudentAdmin(u: any) { requireDir(u); if (u.role === "rector") fail("Rectoría puede consultar estudiantes, pero no crear, editar, eliminar ni modificar matrículas de estudiantes."); }
function requireIBManager(u: any) { if (!isDir(u) && !isIBDirector(u)) fail("No tienes permisos para administrar Institutos Bíblicos."); }
function requireStaff(u: any) { if (!isStaff(u)) fail("No tienes permisos para esta acción."); }
async function ibGroupIdsFor(u: any, subjectId = "", requestedGroupId = "") {
  let groupIds: string[] = [];
  if (isIBGeneralDirector(u)) {
    const groups = await rows("program_groups", q => q.eq("program_code", "ib").eq("status", "Activo"));
    groupIds = groups.map(x => x.id);
    if (subjectId && groupIds.length) {
      const links = await rows("program_group_subjects", q => q.eq("subject_id", subjectId).eq("active", true).in("group_id", groupIds));
      groupIds = [...new Set(links.map(x => x.group_id))];
    }
  } else if (isIBDirector(u)) {
    const assigned = await rows("program_group_directors", q => q.eq("director_username", u.username));
    groupIds = [...new Set(assigned.map(x => x.group_id))];
    if (subjectId && groupIds.length) {
      const links = await rows("program_group_subjects", q => q.eq("subject_id", subjectId).eq("active", true).in("group_id", groupIds));
      groupIds = [...new Set(links.map(x => x.group_id))];
    }
  } else if (isDir(u)) {
    if (subjectId) {
      const assignments = await rows("program_group_subjects", q => q.eq("subject_id", subjectId).eq("active", true));
      groupIds = [...new Set(assignments.map(x => x.group_id))];
    } else {
      const groups = await rows("program_groups", q => q.eq("program_code", "ib").eq("status", "Activo"));
      groupIds = groups.map(x => x.id);
    }
  } else if (u.role === "profesor") {
    const assignments = await rows("program_group_subjects", q => {
      let z = q.eq("professor_username", u.username).eq("active", true);
      if (subjectId) z = z.eq("subject_id", subjectId);
      return z;
    });
    groupIds = [...new Set(assignments.map(x => x.group_id))];
  }
  if (requestedGroupId) {
    if (!groupIds.includes(requestedGroupId)) fail("No tienes acceso al grupo seleccionado en esta asignatura.");
    return [requestedGroupId];
  }
  return groupIds;
}
async function requireIBGroupAccess(u: any, groupId: string) {
  const group = await one("program_groups", q => q.eq("id", groupId).eq("program_code", "ib"));
  if (!group) fail("Grupo de IB no encontrado.");
  if (isIBDirector(u)) {
    const assigned = await one("program_group_directors", q => q.eq("group_id", groupId).eq("director_username", u.username));
    if (!assigned) fail("Solo puedes acceder al grupo IB que tienes asignado.");
  } else if (!isDir(u)) fail("No tienes permisos para administrar grupos IB.");
  return group;
}
async function ibStudentUsernames(groupIds: string[]) {
  if (!groupIds.length) return [];
  const memberships = await rows("program_group_students", q => q.in("group_id", groupIds));
  return [...new Set(memberships.map(x => x.student_username))];
}
async function requireIBSubject(subjectId: string) {
  const link = await one("program_subjects", q => q.eq("program_code", "ib").eq("subject_id", subjectId).eq("active", true));
  if (!link) fail("Esta asignatura no está incorporada al programa de Institutos Bíblicos.");
}
async function filterIBAttempts(u: any, subjectId: string, attempts: any[], programCode = "", requestedGroupId = "") {
  if (programCode === "ib") {
    const groupIds = await ibGroupIdsFor(u, subjectId, requestedGroupId);
    const usernames = new Set(await ibStudentUsernames(groupIds));
    return attempts.filter(x => usernames.has(x.student_username));
  }
  if (programCode === "pastoral") {
    const students = await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral"));
    const usernames = new Set(students.map(x => x.username));
    return attempts.filter(x => usernames.has(x.student_username));
  }
  return attempts;
}
async function assertIBAttemptScope(u: any, subjectId: string, username: string, programCode = "") {
  if (programCode === "ib") {
    const groupIds = await ibGroupIdsFor(u, subjectId);
    const usernames = await ibStudentUsernames(groupIds);
    if (!usernames.includes(username)) fail("Este estudiante no pertenece al grupo de IB que tienes asignado.");
    return;
  }
  if (programCode === "pastoral") {
    const student = await one("app_users", q => q.eq("username", username).eq("role", "estudiante"));
    if (!student || student.program_code !== "pastoral") fail("Este estudiante no pertenece al Programa Pastoral.");
  }
}

async function subject(id: string) {
  const a = await one("subjects", q => q.eq("id", id));
  if (!a) fail("Asignatura no encontrada.");
  return a;
}
async function subjectAccess(u: any, id: string) {
  requireStaff(u);
  const a = await subject(id);
  if (isIBDirector(u) && u.active_program_code === "ib") {
    await requireIBSubject(id);
    const groupIds = await ibGroupIdsFor(u, id);
    if (!groupIds.length) fail("No tienes esta asignatura asignada a tu grupo IB.");
    return a;
  }
  if (u.role === "profesor") {
    if (u.active_program_code === "ib") {
      const ibAssignment = await one("program_group_subjects", q => q.eq("subject_id", id).eq("professor_username", u.username).eq("active", true));
      if (!ibAssignment) fail("No tienes esta asignatura asignada en el grupo de IB que te corresponde.");
      return a;
    }
    if (a.professor_username !== u.username && a.professor2_username !== u.username) fail("Solo puedes gestionar las asignaturas que tienes asignadas en el Programa Pastoral.");
  }
  return a;
}
async function enrolled(u: any, sid: string) {
  if (u.role === "estudiante") {
    if (u.program_code === "ib") {
      const memberships = await rows("program_group_students", q => q.eq("student_username", u.username));
      const groupIds = memberships.map(x => x.group_id);
      if (!groupIds.length) fail("No perteneces a ningún grupo de Institutos Bíblicos.");
      const assigned = await one("program_group_subjects", q => q.in("group_id", groupIds).eq("subject_id", sid).eq("active", true));
      if (!assigned) fail("No estás matriculado en esta asignatura.");
    } else {
      const m = await one("enrollments", q => q.eq("subject_id", sid).eq("student_username", u.username));
      if (!m) fail("No estás matriculado en esta asignatura.");
    }
  } else await subjectAccess(u, sid);
}
const mapUser = (u: any) => ({ id: u.id, nombre: u.full_name, usuario: u.username, grupo: u.group_name || "", estado: u.status, email: u.email || "", rol: u.role });
const mapStudentProfile = (u: any) => ({ ...mapUser(u), telefono: u.phone || "", correoPersonal: u.personal_email || "", esMisionero: true, campoMisionero: u.mission_field || "", fechaLlegadaCampo: u.mission_start_date || "", areaLiderazgo: u.leadership_area || "", nombreEsposa: u.spouse_name || "", nombresHijos: u.children_names || "", registrado: u.created_at || "" });
const mapSubject = (a: any) => ({ id: a.id, nombre: a.name, descripcion: a.description, color: a.color, profesor: a.professor_username || "", profesorNombre: [a.professor_name, a.professor2_name].filter(Boolean).join(" · "), segundoProfesor: a.professor2_username || "", segundoProfesorNombre: a.professor2_name || "", profesoresNombres: [a.professor_name, a.professor2_name].filter(Boolean).join(" · "), chatAbierto: a.chat_open ? "Si" : "No", creada: a.created_at });
const mapModule = (m: any) => ({ id: m.id, asignaturaId: m.subject_id, titulo: m.title, icono: m.icon, tipo: m.kind, contenido: m.content, orden: m.sort_order, visible: m.visible });
const mapExam = (e: any) => ({ id: e.id, asignaturaId: e.subject_id, titulo: e.title, descripcion: e.description, visible: e.visible, permitirReintento: !!e.allow_retake, tiempoLimiteMinutos: e.time_limit_minutes == null ? null : Number(e.time_limit_minutes), creado: e.created_at });
function stableAssessmentJson(value: any): string {
  if (Array.isArray(value)) return "[" + value.map(stableAssessmentJson).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableAssessmentJson(value[key])).join(",") + "}";
  return JSON.stringify(value);
}
const mapQuestion = (q: any, reveal = false) => {
  const metadata: any = { ...(q.metadata || {}) };
  if (!reveal) { delete metadata.accepted; delete metadata.blanks; delete metadata.correct_text; delete metadata.pairs; delete metadata.model_answer; delete metadata.rubric; }
  const x: any = { id: q.id, examenId: q.exam_id, tipo: q.kind, texto: q.prompt, opciones: q.options, metadata, puntos: Number(q.points), orden: q.sort_order };
  if (reveal) { x.correcta = q.correct_answer; x.metadata = q.metadata || {}; }
  return x;
};
const mapAnnouncement = (a: any) => ({ id: a.id, asignaturaId: a.subject_id, titulo: a.title, cuerpo: a.body, tag: a.tag, autor: a.author, fecha: a.published_at, pin: a.pinned });
const mapProgress = (p: any) => ({ id: p.id, asignaturaId: p.subject_id, usuario: p.student_username, nombre: p.student_name, tipo: p.item_type, itemId: p.item_id, completado: p.completed, fecha: p.updated_at });
async function professorCredential(name: string, email = "") {
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").split(".").slice(0, 2).join(".") || "prof";
  let username = base, n = 2;
  while (await one("app_users", q => q.eq("username", username))) username = base + n++;
  const password = Array.from(crypto.getRandomValues(new Uint8Array(10))).map(x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 32]).join("");
  const u = await insert("app_users", { username, full_name: name, email, role: "profesor", status: "Activo", password_hash: await hashPassword(password) });
  return { user: u, credentials: { nombre: name, usuario: username, clave: password, email } };
}
async function progressSummary(sid: string, username: string) {
  const [mods, exams, progress] = await Promise.all([
    rows("modules", q => q.eq("subject_id", sid).eq("visible", true)),
    rows("exams", q => q.eq("subject_id", sid).eq("visible", true)),
    rows("progress", q => q.eq("subject_id", sid).eq("student_username", username))
  ]);
  const doneM = mods.filter(mod => {
    let content: any = {}, count = 1;
    if (["leccion", "recursos", "vocabulario"].includes(mod.kind)) {
      try { content = JSON.parse(mod.content || "{}"); } catch { return false; }
      count = mod.kind === "leccion" ? (content.paginas || []).length : mod.kind === "recursos" ? (content.items || []).length : (content.filas || []).length;
    }
    if (!count) return false;
    const prefix = mod.id + ":";
    const completed = new Set(progress.filter(x => x.item_type === "pagina" && x.completed && String(x.item_id).startsWith(prefix)).map(x => x.item_id));
    return Array.from({ length: count }, (_, i) => completed.has(prefix + i)).every(Boolean);
  }).length;
  const doneE = new Set(progress.filter(x => x.item_type === "examen" && x.completed).map(x => x.item_id));
  const total = mods.length + exams.length;
  const done = doneM + exams.filter(x => doneE.has(x.id)).length;
  return { done, tot: total, pct: total ? Math.round(done / total * 100) : 0 };
}
async function uploadResourceToRepository(subjectId: string, filename: string, mime: string, base64: string) {
  const token = Deno.env.get("GITHUB_TOKEN");
  if (!token) fail("La carga al repositorio todavía no está configurada. La dirección debe añadir el secreto GITHUB_TOKEN en Supabase Functions.");
  const raw = clean(filename).split(/[\\/]/).pop() || "recurso";
  const extMatch = raw.match(/\.(html?|png|jpe?g|webp|gif)$/i);
  if (!extMatch) fail("Solo se permiten archivos HTML, PNG, JPG, WEBP o GIF.");
  const ext = extMatch[0].toLowerCase();
  const isHtml = ext === ".html" || ext === ".htm";
  const expectedMime: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
  if (isHtml && mime && !["text/html", "application/xhtml+xml", "application/octet-stream"].includes(mime)) fail("El tipo de archivo HTML no es válido.");
  if (!isHtml && mime && mime !== expectedMime[ext] && mime !== "application/octet-stream") fail("El tipo de imagen no coincide con su extensión.");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 !== 0) fail("El archivo recibido no tiene un formato válido.");
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0)); } catch { fail("No se pudo decodificar el archivo."); }
  const max = isHtml ? 1024 * 1024 : 5 * 1024 * 1024;
  if (bytes.length < 1 || bytes.length > max) fail(isHtml ? "Los archivos HTML no pueden superar 1 MB." : "Las imágenes no pueden superar 5 MB.");
  const stem = raw.slice(0, -ext.length).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 55) || "recurso";
  // Las páginas HTML se publican como .html.txt (text/plain) y la app las muestra
  // mediante iframe srcdoc con sandbox, evitando ejecución en el origen principal.
  const safeName = stem + "-" + crypto.randomUUID().slice(0, 8) + ext + (isHtml ? ".txt" : "");
  const path = "recursos/" + encodeURIComponent(subjectId) + "/" + encodeURIComponent(safeName);
  const response = await fetch("https://api.github.com/repos/Rol123-m/Canvas-Oficial-del-STBCOr/contents/" + path, {
    method: "PUT",
    headers: { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Añadir recurso educativo de asignatura", content: base64, branch: "main" })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) fail("GitHub no pudo publicar el archivo (" + response.status + "): " + clean(result.message || "error de repositorio"));
  const url = "https://rol123-m.github.io/Canvas-Oficial-del-STBCOr/recursos/" + encodeURIComponent(subjectId) + "/" + encodeURIComponent(safeName);
  return { url, filename: safeName, kind: isHtml ? "html" : "image" };
}

async function gradebookStudentNames(u: any, sid: string, programCode: string, requestedGroupId = "") {
  if (programCode === "ib" || isIBDirector(u)) {
    const groupIds = await ibGroupIdsFor(u, sid, requestedGroupId);
    if (!groupIds.length) return [];
    const memberships = await rows("program_group_students", q => q.in("group_id", groupIds));
    const usernames = [...new Set(memberships.map(x => x.student_username))];
    if (!usernames.length) return [];
    const students = await rows("app_users", q => q.eq("role","estudiante").eq("program_code","ib").in("username",usernames).order("full_name"));
    const groups = await rows("program_groups", q => q.in("id",groupIds));
    return students.map(x => ({nombre:x.full_name,usuario:x.username,grupo:groups.filter(g=>memberships.some(m=>m.group_id===g.id&&m.student_username===x.username)).map(g=>g.name).join(", ")}));
  }
  const enrolls = await rows("enrollments", q => q.eq("subject_id",sid));
  if (!enrolls.length) return [];
  let students = await rows("app_users", q => q.eq("role","estudiante").eq("program_code","pastoral").in("username",enrolls.map(x=>x.student_username)).order("full_name"));
  // En Pastoral el filtro recibido es el nombre del año/grupo (no un ID de IB).
  if (requestedGroupId) students = students.filter(x => String(x.group_name||"").trim() === requestedGroupId);
  return students.map(x=>({nombre:x.full_name,usuario:x.username,grupo:x.group_name||""}));
}
async function ensureExamGradeItems(sid: string, actor: string) {
  const exams = await rows("exams", q => q.eq("subject_id",sid).order("created_at"));
  const existing = await rows("subject_grade_items", q => q.eq("subject_id",sid));
  let order = existing.reduce((m,x)=>Math.max(m,Number(x.sort_order)||0),0);
  for (const ex of exams) {
    if (existing.some(x=>x.exam_id===ex.id)) continue;
    order++;
    await insert("subject_grade_items",{id:uid("ev"),subject_id:sid,title:ex.title,kind:"exam",exam_id:ex.id,max_score:100,weight_points:0,formula_mode:"weighted",sort_order:order,active:true,created_by:actor});
  }
}
async function buildGradebook(u: any, sid: string, programCode: string, groupId = "") {
  await subjectAccess(u,sid);
  await ensureExamGradeItems(sid,u.username);
  const students = await gradebookStudentNames(u,sid,programCode,groupId);
  const items = await rows("subject_grade_items",q=>q.eq("subject_id",sid).eq("active",true).order("sort_order"));
  const manualItems = items.filter(x=>x.kind==="manual");
  const scores = manualItems.length ? await rows("subject_grade_scores",q=>q.in("item_id",manualItems.map(x=>x.id))) : [];
  const examItems = items.filter(x=>x.kind==="exam"&&x.exam_id);
  const hasExamGroup = items.some(x=>x.kind==="exam_group");
  const allExams = hasExamGroup ? await rows("exams",q=>q.eq("subject_id",sid)) : [];
  const examIds = [...new Set([...examItems.map(x=>x.exam_id),...allExams.map(x=>x.id)])];
  const attempts = examIds.length&&students.length ? await rows("exam_attempts",q=>q.in("exam_id",examIds).in("student_username",students.map(s=>s.usuario)).order("attempted_at",{ascending:false})) : [];
  const finals = students.length ? await rows("subject_grade_final_records",q=>q.eq("subject_id",sid).in("student_username",students.map(s=>s.usuario))) : [];
  const byStudent = students.map(st=>{
    const grades = {};
    for(const item of items){
      if(item.kind==="manual"){
        const g=scores.find(x=>x.item_id===item.id&&x.student_username===st.usuario);
        if(g) grades[item.id]={score:Number(g.score),rawScore:Number(g.score),rawTotal:Number(item.max_score),feedback:g.feedback||"",date:g.updated_at,source:"manual"};
      } else if(item.kind==="exam_group"){
        const byExam=new Map<string,any>();
        for(const a of attempts.filter(x=>x.student_username===st.usuario&&x.review_status==="graded")){
          const total=Number(a.total||0),score=Number(a.reviewed_score!==null?a.reviewed_score:a.score);
          if(total<=0)continue;
          const prev=byExam.get(a.exam_id);
          if(!prev||score/total>prev.score/prev.total)byExam.set(a.exam_id,{score,total,date:a.attempted_at});
        }
        if(byExam.size){const vals=[...byExam.values()],pct=vals.reduce((s,x)=>s+x.score/x.total*100,0)/vals.length;grades[item.id]={score:Math.round(pct*100)/100,rawScore:Math.round(pct*100)/100,rawTotal:100,date:vals[0]?.date,source:"exam_group",attempts:byExam.size};}
      } else {
        const eligible=attempts.filter(x=>x.exam_id===item.exam_id&&x.student_username===st.usuario&&x.review_status==="graded");
        let best:any=null;
        for(const a of eligible){const score=Number(a.reviewed_score!==null?a.reviewed_score:a.score),total=Number(a.total||0);if(total<=0)continue;if(!best||score/total>best.score/best.total)best={score,total,date:a.attempted_at};}
        if(best) grades[item.id]={score:Math.round(best.score/best.total*10000)/100,rawScore:best.score,rawTotal:best.total,date:best.date,source:"exam"};
      }
    }
    const earned=items.reduce((sum,it)=>{const g=grades[it.id];return sum+(g?Math.max(0,Math.min(Number(it.max_score),g.score))/Number(it.max_score)*Number(it.weight_points):0);},0);
    const possible=items.reduce((sum,it)=>sum+Number(it.weight_points||0),0);
    const final=finals.find(x=>x.student_username===st.usuario)||null;
    // Fuente única de la nota: si existe una evaluación manual "Examen Final",
    // su calificación alimenta el campo de examen aunque aún no exista cierre.
    const finalManualItem=items.find(it=>it.kind==="manual"&&/examen.*final|final.*examen/i.test(String(it.title||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")));
    const finalManualGrade=finalManualItem?grades[finalManualItem.id]:null;
    const manualFinalScore=finalManualGrade?Math.round((Number(finalManualGrade.score)/Number(finalManualItem.max_score))*10000)/100:null;
    // La nota manual vigente tiene prioridad sobre cualquier registro anterior.
    const finalExamScore=manualFinalScore!=null?manualFinalScore:(final?.final_exam_score!=null?Number(final.final_exam_score):null);
    return {...st,grades,acumulado:Math.round(earned*100)/100,ponderacionConfigurada:Math.round(possible*100)/100,notaCurso:Math.round(earned*100)/100,notaExamenFinal:finalExamScore,examenFinalId:final?.final_exam_id||"",notaCursoRegistrada:final?.course_final_score==null?Math.round(earned*100)/100:Number(final.course_final_score),finalizada:!!final?.finalized_at,convocatoria:final?.convocatoria||1,fechaExamen:final?.exam_date||"",firma:final?.exam_signature||"",observaciones:final?.notes||""};
  });
  const average=byStudent.length?Math.round(byStudent.reduce((s,x)=>s+x.acumulado,0)/byStudent.length*100)/100:0;
  return {asigId:sid,items:items.map(x=>({id:x.id,titulo:x.title,tipo:x.kind,examenId:x.exam_id,maximo:Number(x.max_score),peso:Number(x.weight_points),modo:x.formula_mode,orden:x.sort_order})),students:byStudent,promedioGrupo:average,pesoConfigurado:items.reduce((s,x)=>s+Number(x.weight_points||0),0)};
}

async function handle(action: string, p: any, u: any) {
  if (u) u.active_program_code = clean(p.programCode || p.auth?.programCode) || (isIBDirector(u) ? "ib" : (u.program_code || "pastoral"));
  const asigId = clean(p.asigId || p.asig?.id || p.pesta?.asignaturaId || p.examen?.asignaturaId || p.anuncio?.asignaturaId);
  switch (action) {
    case "ping": return { ok: true, modo: "supabase" };
    case "login":
    case "loginProfesor":
    case "loginStaff": {
      const code = clean(p.codigo);
      const username = clean(p.u).toLowerCase();
      const roleFilter = action === "login" ? ["estudiante"] : action === "loginProfesor" ? ["profesor"] : ["rector", "decano", "secretaria", "tecnologia", "ib_director"];
      let candidates;
      if (action === "loginStaff") {
        // Los códigos de acceso de Personal son secretos independientes del rol
        // y no contienen prefijos como "rector-" o "secretaria-".
        candidates = await rows("app_users", q => q.in("role", roleFilter).eq("status", "Activo"));
      } else candidates = await rows("app_users", q => q.eq("username", username).in("role", roleFilter));
      const found = await (async () => { for (const x of candidates) if (await verifyPassword(clean(action === "loginStaff" ? p.codigo : p.p), x.password_hash)) return x; return null; })();
      if (!found || found.status !== "Activo") fail(action === "loginStaff" ? "Clave de acceso no válida." : "Usuario o contraseña incorrectos.");
      return await makeSession(found);
    }
    default: break;
  }
  if (!u) fail("Inicia sesión para continuar.");
  switch (action) {
    case "getPrograms": {
      if (u.role === "estudiante") {
        const code = u.program_code || "pastoral";
        return [{ code, nombre: code === "ib" ? "Institutos Bíblicos" : "Programa Pastoral" }];
      }
      if (isIBDirector(u) || isIBGeneralDirector(u)) return [{ code: "ib", nombre: "Institutos Bíblicos" }];
      if (isDir(u)) return [{ code: "pastoral", nombre: "Programa Pastoral" }, { code: "ib", nombre: "Institutos Bíblicos" }];
      if (u.role === "profesor") {
        const [legacy, ib] = await Promise.all([
          rows("subjects", q => q.or("professor_username.eq." + u.username + ",professor2_username.eq." + u.username)),
          rows("program_group_subjects", q => q.eq("professor_username", u.username).eq("active", true))
        ]);
        const programs = [];
        if (legacy.length) programs.push({ code: "pastoral", nombre: "Programa Pastoral" });
        if (ib.length) programs.push({ code: "ib", nombre: "Institutos Bíblicos" });
        return programs;
      }
      return [];
    }
    case "getIBProgressGroups": {
      await subjectAccess(u, clean(p.asigId));
      const groupIds = await ibGroupIdsFor(u, clean(p.asigId));
      if (!groupIds.length) return [];
      const groups = await rows("program_groups", q => q.in("id", groupIds).order("name"));
      return groups.map(g => ({ id: g.id, nombre: g.name, ubicacion: g.location }));
    }
    case "getIBGroups": {
      requireIBManager(u);
      const allowedGroupIds = isIBDirector(u) ? await ibGroupIdsFor(u) : null;
      if (allowedGroupIds && !allowedGroupIds.length) return [];
      const groups = await rows("program_groups", q => {
        let z = q.eq("program_code", "ib").order("name");
        if (allowedGroupIds) z = z.in("id", allowedGroupIds);
        return z;
      });
      const memberships = groups.length ? await rows("program_group_students", q => q.in("group_id", groups.map(x => x.id))) : [];
      const assignments = groups.length ? await rows("program_group_subjects", q => q.in("group_id", groups.map(x => x.id)).eq("active", true)) : [];
      return groups.map(g => ({ id: g.id, nombre: g.name, ubicacion: g.location, estado: g.status, estudiantes: memberships.filter(x => x.group_id === g.id).length, asignaturas: assignments.filter(x => x.group_id === g.id).length }));
    }
    case "getIBDirectorAccounts": {
      if (!isDir(u) || isIBDirector(u)) fail("Solo la administración general puede consultar directores IB.");
      const accounts = await rows("app_users", q => q.eq("role", "ib_director").eq("status", "Activo").order("full_name"));
      const assignments = accounts.length ? await rows("program_group_directors", q => q.in("director_username", accounts.map(x => x.username))) : [];
      return accounts.map(x => ({ nombre: x.full_name, usuario: x.username, grupoId: assignments.find(a => a.director_username === x.username)?.group_id || "" }));
    }
    case "saveIBDirector": {
      if (!isDir(u) || isIBDirector(u)) fail("Solo la administración general puede crear o asignar directores IB.");
      const group = await one("program_groups", q => q.eq("id", clean(p.groupId)).eq("program_code", "ib"));
      if (!group) fail("Grupo IB no encontrado.");
      let account: any = null, credential = "";
      if (clean(p.directorUsername)) {
        account = await one("app_users", q => q.eq("username", clean(p.directorUsername)).eq("role", "ib_director"));
        if (!account || account.status !== "Activo") fail("La cuenta de director no existe o está inactiva.");
      } else {
        const fullName = clean(p.nombre);
        if (!fullName) fail("Escribe el nombre completo del director.");
        const base = ("ib." + fullName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "")).slice(0, 45) || "ib.director";
        let username = base, n = 2;
        while (await one("app_users", q => q.eq("username", username))) username = base + "." + n++;
        credential = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 32]).join("");
        account = await insert("app_users", { username, full_name: fullName, email: clean(p.email), role: "ib_director", status: "Activo", program_code: "ib", password_hash: await hashPassword(credential) });
      }
      const existing = await one("program_group_directors", q => q.eq("director_username", account.username));
      if (existing && existing.group_id !== group.id) fail("Este director ya está asignado a otro grupo IB. Retira primero su asignación anterior.");
      if (!existing) await insert("program_group_directors", { id: uid("ibd"), group_id: group.id, director_username: account.username });
      if (account.program_code !== "ib") await patch("app_users", account.id, { program_code: "ib" });
      if (credential) return { created: true, credenciales: { nombre: account.full_name, usuario: account.username, codigo: credential, rolNombre: "Dirección de Institutos Bíblicos" }, grupo: group.name };
      return { created: false, nombre: account.full_name, usuario: account.username, grupo: group.name };
    }
    case "createIBGroup": {
      if (!isDir(u) || isIBDirector(u)) fail("Solo la administración general puede crear grupos IB.");
      const name = clean(p.nombre);
      if (!name) fail("Escribe el nombre del IB.");
      const exists = await one("program_groups", q => q.eq("program_code", "ib").eq("name", name));
      if (exists) fail("Ya existe un grupo con ese nombre.");
      const group = await insert("program_groups", { id: uid("ibg"), program_code: "ib", name, location: clean(p.ubicacion), created_by: u.username });
      return { id: group.id, nombre: group.name, ubicacion: group.location };
    }
    case "getIBGroupDetails": {
      requireIBManager(u);
      const group = await requireIBGroupAccess(u, clean(p.groupId));
      const memberships = await rows("program_group_students", q => q.eq("group_id", group.id));
      const students = memberships.length ? await rows("app_users", q => q.eq("role", "estudiante").in("username", memberships.map(x => x.student_username)).order("full_name")) : [];
      const assignments = await rows("program_group_subjects", q => q.eq("group_id", group.id).eq("active", true));
      const subjects = [];
      for (const a of assignments) {
        const s = await subject(a.subject_id);
        const prof = a.professor_username ? await one("app_users", q => q.eq("username", a.professor_username)) : null;
        subjects.push({ id: s.id, nombre: s.name, profesor: prof?.full_name || "Sin asignar", profesorUsuario: a.professor_username || "" });
      }
      const directorLinks = await rows("program_group_directors", q => q.eq("group_id", group.id));
      const directors = directorLinks.length ? await rows("app_users", q => q.in("username", directorLinks.map(x => x.director_username)).eq("role", "ib_director")) : [];
      return { grupo: { id: group.id, nombre: group.name, ubicacion: group.location }, estudiantes: students.map(mapUser), asignaturas: subjects, directores: directors.map(x => ({ nombre: x.full_name, usuario: x.username, email: x.email || "" })) };
    }
    case "getIBSubjectCatalog": {
      requireIBManager(u);
      const [pastoralLinks, ibLinks] = await Promise.all([
        rows("program_subjects", q => q.eq("program_code", "pastoral").eq("active", true)),
        rows("program_subjects", q => q.eq("program_code", "ib").eq("active", true))
      ]);
      const ids = [...new Set([...pastoralLinks, ...ibLinks].map(x => x.subject_id))];
      const subjects = ids.length ? await rows("subjects", q => q.in("id", ids)) : [];
      return subjects.map(s => ({ ...mapSubject(s), enIB: ibLinks.some(x => x.subject_id === s.id) }));
    }
    case "setIBGroupProfessor": {
      const group = await requireIBGroupAccess(u, clean(p.groupId));
      const subjectId = clean(p.subjectId);
      const assignment = await one("program_group_subjects", q => q.eq("group_id", group.id).eq("subject_id", subjectId).eq("active", true));
      if (!assignment) fail("La asignatura no está vinculada a este grupo IB.");
      let professorUsername: string | null = null;
      if (clean(p.profesorUsuario)) {
        const professor = await one("app_users", q => q.eq("username", clean(p.profesorUsuario)).eq("role", "profesor").eq("status", "Activo"));
        if (!professor) fail("Profesor no encontrado o inactivo.");
        professorUsername = professor.username;
      }
      await patch("program_group_subjects", assignment.id, { professor_username: professorUsername });
      return { ok: true, profesor: professorUsername || "" };
    }
    case "createIBSubject": {
      requireIBManager(u);
      const group = await requireIBGroupAccess(u, clean(p.groupId));
      const name = clean(p.nombre);
      if (!name) fail("Escribe el nombre de la asignatura.");
      let professorUsername: string | null = null;
      if (clean(p.profesorUsuario)) {
        const prof = await one("app_users", q => q.eq("username", clean(p.profesorUsuario)).eq("role", "profesor").eq("status", "Activo"));
        if (!prof) fail("Profesor no encontrado o inactivo.");
        professorUsername = prof.username;
      }
      const subjectId = uid("asig");
      const created = await insert("subjects", {
        id: subjectId, name, description: clean(p.descripcion), color: clean(p.color) || "#14385c",
        professor_username: null, professor_name: "", chat_open: false
      });
      const programLink = await one("program_subjects", q => q.eq("program_code", "ib").eq("subject_id", subjectId));
      if (!programLink) await insert("program_subjects", { id: uid("psib"), program_code: "ib", subject_id: subjectId });
      const assignment = await one("program_group_subjects", q => q.eq("group_id", group.id).eq("subject_id", subjectId));
      if (assignment) await patch("program_group_subjects", assignment.id, { professor_username: professorUsername, active: true });
      else await insert("program_group_subjects", { id: uid("igs"), group_id: group.id, subject_id: subjectId, professor_username: professorUsername });
      return { ok: true, subjectId: created.id, nombre: created.name, grupo: group.name };
    }
    case "importIBSubject": {
      requireIBManager(u);
      const group = await requireIBGroupAccess(u, clean(p.groupId));
      const s = await subject(clean(p.subjectId));
      let link = await one("program_subjects", q => q.eq("program_code", "ib").eq("subject_id", s.id));
      if (!link) await insert("program_subjects", { id: uid("psib"), program_code: "ib", subject_id: s.id });
      let profUsername: string | null = null;
      if (clean(p.profesorUsuario)) {
        const prof = await one("app_users", q => q.eq("username", clean(p.profesorUsuario)).eq("role", "profesor").eq("status", "Activo"));
        if (!prof) fail("Profesor no encontrado o inactivo.");
        profUsername = prof.username;
      }
      const old = await one("program_group_subjects", q => q.eq("group_id", group.id).eq("subject_id", s.id));
      if (old) await patch("program_group_subjects", old.id, { professor_username: profUsername, active: true });
      else await insert("program_group_subjects", { id: uid("igs"), group_id: group.id, subject_id: s.id, professor_username: profUsername });
      const members = await rows("program_group_students", q => q.eq("group_id", group.id));
      return { ok: true, asignatura: s.name, estudiantesMatriculados: members.length };
    }
    case "createIBStudents": {
      requireIBManager(u); if (u.role === "rector") fail("Rectoría no puede crear ni modificar cuentas de estudiantes.");
      const group = await requireIBGroupAccess(u, clean(p.groupId));
      const names = Array.isArray(p.estudiantes) ? p.estudiantes : [];
      if (!names.length || names.length > 100) fail("Envía una lista de entre 1 y 100 estudiantes.");
      const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
      const made = [];
      for (const rawName of names) {
        const fullName = clean(rawName);
        if (!fullName) continue;
        const groupSlug = clean(group.location || group.name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 16) || "ib";
        const studentSlug = fullName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 30) || "alumno";
        const base = ("ib." + groupSlug + "." + studentSlug).slice(0, 55);
        let username = base, suffix = 2;
        while (await one("app_users", q => q.eq("username", username))) username = base.slice(0, 28) + suffix++;
        const password = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(x => alphabet[x % alphabet.length]).join("");
        const user = await insert("app_users", { username, full_name: fullName, role: "estudiante", status: "Activo", program_code: "ib", group_name: group.name, password_hash: await hashPassword(password) });
        await insert("program_group_students", { id: uid("ibm"), group_id: group.id, student_username: user.username });
        made.push({ nombre: fullName, usuario: username, clave: password });
      }
      return { grupo: group.name, creados: made.length, credenciales: made };
    }
    case "getEstudiantes": {
      if (isDir(u) && clean(p.programCode || p.auth?.programCode) === "ib") {
        const groupIds = await ibGroupIdsFor(u);
        const memberships = groupIds.length ? await rows("program_group_students", q => q.in("group_id", groupIds)) : [];
        const usernames = isIBGeneralDirector(u) ? null : new Set(memberships.map(x => x.student_username));
        const students = await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "ib").order("full_name"));
        return students.filter(x => !usernames || usernames.has(x.username)).map(mapStudentProfile);
      }
      requireDir(u);
      return (await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral").order("full_name"))).map(mapStudentProfile);
    }
    case "getCandidatosMatricula": {
      await subjectAccess(u, p.asigId);
      if (isDir(u) && clean(p.programCode || p.auth?.programCode) === "ib") return (await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "ib").order("full_name"))).map(mapUser);
      return (await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral").order("full_name"))).map(mapUser);
    }
    case "saveEstudiante": {
      requireStudentAdmin(u);
      const e = p.est || {};
      if (!clean(e.nombre) || !clean(e.usuario)) fail("Nombre y usuario son obligatorios.");
      const existing = await one("app_users", q => q.eq("username", clean(e.usuario).toLowerCase()));
      const data: any = { full_name: e.nombre, username: clean(e.usuario).toLowerCase(), group_name: e.grupo || "1.er año", status: e.estado || "Activo", role: "estudiante" };
      if (["telefono","correoPersonal","esMisionero","campoMisionero","fechaLlegadaCampo","areaLiderazgo","nombreEsposa","nombresHijos"].some(k => Object.prototype.hasOwnProperty.call(e,k))) {
        data.phone = clean(e.telefono); data.personal_email = clean(e.correoPersonal);
        if (Object.prototype.hasOwnProperty.call(e,"areaLiderazgo")) data.leadership_area = clean(e.areaLiderazgo);
        if (Object.prototype.hasOwnProperty.call(e,"esMisionero") || Object.prototype.hasOwnProperty.call(e,"campoMisionero") || Object.prototype.hasOwnProperty.call(e,"fechaLlegadaCampo")) {
          data.is_missionary = true; data.mission_field = clean(e.campoMisionero);
          data.mission_start_date = clean(e.fechaLlegadaCampo) ? clean(e.fechaLlegadaCampo) + "-01" : null;
        }
        data.spouse_name = clean(e.nombreEsposa); data.children_names = clean(e.nombresHijos);
      }
      if (clean(e.clave)) data.password_hash = await hashPassword(e.clave);
      if (e.id) {
        const { data: updated, error } = await db.from("app_users").update(data).eq("id", e.id).eq("role", "estudiante").select("id").maybeSingle();
        if (error) throw error; if (!updated) fail("Estudiante no encontrado.");
      } else {
        if (!clean(e.clave)) fail("El estudiante nuevo necesita contraseña.");
        if (existing) fail("Ya existe un estudiante con ese usuario.");
        data.password_hash = await hashPassword(e.clave); await insert("app_users", data);
      }
      return { ok: true };
    }
    case "changeStudentGroup": {
      requireStudentAdmin(u);
      const username = clean(p.usuario).toLowerCase(), targetName = clean(p.nuevoGrupo);
      if (!username || !targetName) fail("Selecciona un estudiante y el nuevo grupo.");
      const student = await one("app_users", q => q.eq("username", username).eq("role", "estudiante"));
      if (!student) fail("Estudiante no encontrado.");
      if ((student.program_code || "pastoral") === "ib") {
        requireIBManager(u);
        const target = await one("program_groups", q => q.eq("id", clean(p.groupId)).eq("program_code", "ib"));
        if (!target || target.name !== targetName) fail("El grupo de destino no es válido.");
        await requireIBGroupAccess(u, target.id);
        const allowed = await ibGroupIdsFor(u), memberships = await rows("program_group_students", q => q.eq("student_username", username));
        if (!memberships.length || memberships.some(m => !allowed.includes(m.group_id))) fail("No tienes permisos sobre todos los grupos actuales de este estudiante.");
        const previous = await rows("program_groups", q => q.in("id", memberships.map(m => m.group_id)));
        for (const m of memberships) await remove("program_group_students", m.id);
        await insert("program_group_students", { id: uid("ibm"), group_id: target.id, student_username: username });
        await patch("app_users", student.id, { group_name: target.name });
        await insert("student_group_history", { student_id: student.id, student_username: username, program_code: "ib", previous_group: previous.map(g => g.name).join(", "), new_group: target.name, changed_by: u.username });
        return { ok: true };
      }
      const previous = student.group_name || "Sin grupo"; if (previous === targetName) fail("El estudiante ya pertenece a ese grupo.");
      await patch("app_users", student.id, { group_name: targetName });
      const enrollments = await rows("enrollments", q => q.eq("student_username", username));
      for (const enrollment of enrollments) await patch("enrollments", enrollment.id, { group_name: targetName });
      await insert("student_group_history", { student_id: student.id, student_username: username, program_code: "pastoral", previous_group: previous, new_group: targetName, changed_by: u.username });
      return { ok: true };
    }
    case "changeStudentGroupBulk": {
      requireStudentAdmin(u);
      const programCode = clean(p.programCode || "pastoral"), sourceName = clean(p.sourceGroup), targetName = clean(p.nuevoGrupo);
      if (!sourceName || !targetName || sourceName === targetName) fail("Selecciona grupos de origen y destino diferentes.");
      if (programCode === "ib") {
        requireIBManager(u);
        const source = await one("program_groups", q => q.eq("id", clean(p.sourceGroupId)).eq("program_code", "ib"));
        const target = await one("program_groups", q => q.eq("id", clean(p.groupId)).eq("program_code", "ib"));
        if (!source || source.name !== sourceName || !target || target.name !== targetName) fail("Los grupos seleccionados no son válidos.");
        await requireIBGroupAccess(u, source.id); await requireIBGroupAccess(u, target.id);
        const memberships = await rows("program_group_students", q => q.eq("group_id", source.id));
        if (!memberships.length) fail("El grupo de origen no tiene seminaristas.");
        const users = await rows("app_users", q => q.in("username", memberships.map(m => m.student_username)).eq("role", "estudiante").eq("program_code", "ib"));
        if (users.length !== memberships.length) fail("No se pudo validar a todos los seminaristas del grupo.");
        for (const student of users) { await patch("app_users", student.id, { group_name: target.name }); await insert("student_group_history", { student_id: student.id, student_username: student.username, program_code: "ib", previous_group: source.name, new_group: target.name, changed_by: u.username }); }
        for (const membership of memberships) { await remove("program_group_students", membership.id); await insert("program_group_students", { id: uid("ibm"), group_id: target.id, student_username: membership.student_username }); }
        return { ok: true, movidos: users.length };
      }
      if (programCode !== "pastoral") fail("Programa no válido.");
      const students = await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral").eq("group_name", sourceName));
      if (!students.length) fail("No hay seminaristas en el grupo de origen.");
      for (const student of students) {
        await patch("app_users", student.id, { group_name: targetName });
        const enrollments = await rows("enrollments", q => q.eq("student_username", student.username));
        for (const enrollment of enrollments) await patch("enrollments", enrollment.id, { group_name: targetName });
        await insert("student_group_history", { student_id: student.id, student_username: student.username, program_code: "pastoral", previous_group: sourceName, new_group: targetName, changed_by: u.username });
      }
      return { ok: true, movidos: students.length };
    }
    case "getStudentGroupHistory": {
      requireDir(u);
      const student = await one("app_users", q => q.eq("username", clean(p.usuario)).eq("role", "estudiante"));
      if (!student) fail("Estudiante no encontrado.");
      if ((student.program_code || "pastoral") === "ib") {
        const allowed = await ibGroupIdsFor(u), current = await rows("program_group_students", q => q.eq("student_username", student.username));
        if (!isIBGeneralDirector(u) && !current.some(m => allowed.includes(m.group_id))) fail("No tienes acceso al expediente de este estudiante.");
      }
      return (await rows("student_group_history", q => q.eq("student_id", student.id).order("changed_at", { ascending: false }))).map(h => ({ anterior: h.previous_group, nuevo: h.new_group, fecha: h.changed_at, responsable: h.changed_by }));
    }
    case "deleteEstudiante": {
      requireStudentAdmin(u);
      const old = await one("app_users", q => q.eq("id", p.id).eq("role", "estudiante"));
      if (old) await remove("app_users", old.id);
      return { ok: true };
    }
    case "importarEstudiantes": {
      requireStudentAdmin(u);
      let nuevos = 0, actualizados = 0;
      for (const line of String(p.texto || "").split(/\r?\n/)) {
        const v = line.trim().split(/[;,\t]/).map((x: string) => x.trim());
        if (!v[0] || /nombre/i.test(v[0]) || !v[2] || !v[3]) continue;
        const [nombre, grupo, usuario, clave, estado] = v;
        const old = await one("app_users", q => q.eq("username", usuario.toLowerCase()));
        const d: any = { full_name: nombre, group_name: grupo || "Sin grupo", status: estado || "Activo", role: "estudiante" };
        if (clave) d.password_hash = await hashPassword(clave);
        if (old) { await patch("app_users", old.id, d); actualizados++; }
        else { d.username = usuario.toLowerCase(); if (!clave) continue; await insert("app_users", d); nuevos++; }
      }
      return { nuevos, actualizados };
    }
    case "getStaffAccounts": {
      if (!isTechnology(u)) fail("Solo Tecnología puede consultar las cuentas del personal.");
      const staff = await rows("app_users", q => q.order("full_name"));
      return staff.filter(x => ["profesor", "rector", "decano", "secretaria", "tecnologia", "ib_director"].includes(x.role) || x.is_technology)
        .map(x => ({ id: x.id, nombre: x.full_name, usuario: x.username, email: x.email || "", rol: x.role, rolNombre: ({ profesor: "Profesor", rector: "Rectoría", decano: "Decanato", secretaria: "Secretaría", tecnologia: "Tecnología", ib_director: "Dirección de Institutos Bíblicos" } as any)[x.role] || x.role, estado: x.status, esTecnologia: !!x.is_technology }));
    }
    case "resetStaffCredential": {
      if (!isTechnology(u)) fail("Solo Tecnología puede restablecer credenciales del personal.");
      const account = await one("app_users", q => q.eq("username", clean(p.usuario)).in("role", ["profesor", "rector", "decano", "secretaria", "tecnologia", "ib_director"]));
      if (!account) fail("Cuenta de personal no encontrada.");
      if (account.id === u.id) fail("No puedes restablecer tu propia credencial desde esta pantalla.");
      if (account.status !== "Activo") fail("La cuenta está inactiva. Actívala antes de restablecer su credencial.");
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 32]).join("");
      const isProfessor = account.role === "profesor", credential = secret;
      await patch("app_users", account.id, { password_hash: await hashPassword(credential) });
      const { error: sessionError } = await db.from("canvas_sessions").delete().eq("user_id", account.id);
      if (sessionError) throw sessionError;
      return { credenciales: { nombre: account.full_name, usuario: account.username, rol: account.role, rolNombre: ({ profesor: "Profesor", rector: "Rectoría", decano: "Decanato", secretaria: "Secretaría", tecnologia: "Tecnología", ib_director: "Dirección de Institutos Bíblicos" } as any)[account.role] || account.role, ...(isProfessor ? { clave: credential } : { codigo: credential }), email: account.email || "" } };
    }
    case "getProfesores": {
      if (!isIBDirector(u)) requireDir(u);
      return (await rows("app_users", q => q.eq("role", "profesor").order("full_name"))).map(mapUser);
    }
    case "saveProfesor": {
      requireDir(u);
      const q = p.prof || {};
      if (!clean(q.nombre)) fail("El profesor necesita un nombre.");
      if (q.id) {
        const d: any = { full_name: q.nombre, email: q.email || "", status: q.estado || "Activo" };
        if (q.clave) d.password_hash = await hashPassword(q.clave);
        const updated = await patch("app_users", q.id, d);
        if (!updated) fail("Profesor no encontrado.");
        return { ok: true, credenciales: q.clave ? { nombre: q.nombre, usuario: updated.username, clave: q.clave, email: q.email || "" } : null };
      }
      const made = await professorCredential(q.nombre, q.email || "");
      return { ok: true, credenciales: made.credentials };
    }
    case "resetClaveProfesor": {
      requireDir(u);
      const pr = await one("app_users", q => q.eq("username", clean(p.usuario)).eq("role", "profesor"));
      if (!pr) fail("Profesor no encontrado.");
      const password = Array.from(crypto.getRandomValues(new Uint8Array(10))).map(x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 32]).join("");
      await patch("app_users", pr.id, { password_hash: await hashPassword(password) });
      return { credenciales: { nombre: pr.full_name, usuario: pr.username, clave: password, email: pr.email || "" } };
    }
    case "deleteProfesor": {
      requireDir(u);
      const { error: subjectError } = await db.from("subjects").update({ professor_username: null, professor_name: "" }).eq("professor_username", clean(p.usuario));
      if (subjectError) throw subjectError;
      const pr = await one("app_users", q => q.eq("username", clean(p.usuario)).eq("role", "profesor"));
      if (pr) await remove("app_users", pr.id);
      return { ok: true };
    }
    case "getAsignaturas": {
      const requestedProgram = clean(p.programCode || p.auth?.programCode) || (isIBDirector(u) ? "ib" : "pastoral");
      if (u.role === "estudiante") {
        if (u.program_code === "ib") {
          const memberships = await rows("program_group_students", q => q.eq("student_username", u.username));
          const groupIds = memberships.map(x => x.group_id);
          if (!groupIds.length) return [];
          const assignments = await rows("program_group_subjects", q => q.in("group_id", groupIds).eq("active", true));
          const ids = [...new Set(assignments.map(x => x.subject_id))];
          return ids.length ? (await rows("subjects", q => q.in("id", ids))).map(mapSubject) : [];
        }
        const es = await rows("enrollments", q => q.eq("student_username", u.username));
        if (!es.length) return [];
        return (await rows("subjects", q => q.in("id", es.map(x => x.subject_id)))).map(mapSubject);
      }
      if (isIBDirector(u) && requestedProgram === "ib") {
        const groupIds = await ibGroupIdsFor(u);
        const assignments = groupIds.length ? await rows("program_group_subjects", q => q.in("group_id", groupIds).eq("active", true)) : [];
        const ids = [...new Set(assignments.map(x => x.subject_id))];
        return ids.length ? (await rows("subjects", q => q.in("id", ids))).map(mapSubject) : [];
      }
      if (isDir(u) && requestedProgram === "ib") {
        const links = await rows("program_subjects", q => q.eq("program_code", "ib").eq("active", true));
        return links.length ? (await rows("subjects", q => q.in("id", links.map(x => x.subject_id)))).map(mapSubject) : [];
      }
      if (u.role === "profesor") {
        if (requestedProgram === "ib") {
          const ib = await rows("program_group_subjects", q => q.eq("professor_username", u.username).eq("active", true));
          const ids = [...new Set(ib.map(x => x.subject_id))];
          return ids.length ? (await rows("subjects", q => q.in("id", ids))).map(mapSubject) : [];
        }
        return (await rows("subjects", q => q.or("professor_username.eq." + u.username + ",professor2_username.eq." + u.username))).map(mapSubject);
      }
      requireDir(u);
      const links = await rows("program_subjects", q => q.eq("program_code", requestedProgram).eq("active", true));
      return links.length ? (await rows("subjects", q => q.in("id", links.map(x => x.subject_id)))).map(mapSubject) : [];
    }
    case "saveAsignatura": {
      const a = p.asig || {};
      if (!clean(a.nombre)) fail("La asignatura necesita un nombre.");
      if (a.id) {
        const old = await subject(a.id);
        if (u.role === "profesor") {
          await subjectAccess(u, a.id);
          await patch("subjects", a.id, { name: a.nombre, description: a.descripcion || "", color: a.color || old.color });
        } else {
          requireDir(u);
          await patch("subjects", a.id, { name: a.nombre, description: a.descripcion || "", color: a.color || old.color });
        }
        return { ok: true };
      }
      requireDir(u);
      let profUser = "", profName = "", credentials = null;
      if (a.profesorUsuario === "__nuevo__") {
        const made = await professorCredential(a.profesorNuevo?.nombre || "", a.profesorNuevo?.email || "");
        profUser = made.user.username; profName = made.user.full_name; credentials = made.credentials;
      } else if (a.profesorUsuario) {
        const pr = await one("app_users", q => q.eq("username", a.profesorUsuario).eq("role", "profesor"));
        if (!pr) fail("Profesor no encontrado."); profUser = pr.username; profName = pr.full_name;
      }
      const id = uid("asig");
      await insert("subjects", { id, name: a.nombre, description: a.descripcion || "", color: a.color || "#14385c", professor_username: profUser || null, professor_name: profName, chat_open: false });
      for (const group of (a.grupos || [])) {
        const es = await rows("app_users", q => q.eq("role", "estudiante").eq("group_name", group).eq("status", "Activo"));
        for (const e of es) {
          const exists = await one("enrollments", q => q.eq("subject_id", id).eq("student_username", e.username));
          if (!exists) await insert("enrollments", { id: uid("m"), subject_id: id, student_username: e.username, group_name: e.group_name });
        }
      }
      return { ok: true, credenciales: credentials };
    }
    case "setProfesorAsignatura": {
      requireDir(u);
      const a = await subject(p.asigId);
      let prof, credentials = null;
      if (p.modo === "nuevo") {
        const made = await professorCredential(p.nombre || "", p.email || "");
        prof = made.user; credentials = made.credentials;
      } else {
        prof = await one("app_users", q => q.eq("username", p.usuario).eq("role", "profesor"));
        if (!prof) fail("Profesor no encontrado.");
      }
      await patch("subjects", a.id, { professor_username: prof.username, professor_name: prof.full_name });
      return { ok: true, credenciales: credentials };
    }
    case "deleteAsignatura": {
      requireDir(u);
      const target = await subject(clean(p.id));
      if (!isTechnology(u)) {
        const pending = await one("subject_deletion_requests", q => q.eq("subject_id", target.id).eq("status", "pending"));
        if (pending) fail("Ya existe una solicitud pendiente para esta asignatura.");
        const request = await insert("subject_deletion_requests", { subject_id: target.id, subject_name: target.name, requested_by: u.id, requested_by_username: u.username, requested_by_name: u.full_name, reason: clean(p.reason).slice(0, 1000) });
        return { ok: true, requested: true, requestId: request.id };
      }
      await remove("subjects", target.id);
      return { ok: true, deleted: true };
    }
    case "getDeletionRequests": {
      if (!isTechnology(u)) fail("Solo Tecnología puede revisar estas solicitudes.");
      return (await rows("subject_deletion_requests", q => q.order("created_at", { ascending: false }))).map(x => ({ id:x.id, subjectId:x.subject_id, subjectName:x.subject_name, requestedBy:x.requested_by_name, requestedByUsername:x.requested_by_username, reason:x.reason, status:x.status, createdAt:x.created_at, reviewedAt:x.reviewed_at }));
    }
    case "reviewDeletionRequest": {
      if (!isTechnology(u)) fail("Solo Tecnología puede autorizar eliminaciones.");
      const req = await one("subject_deletion_requests", q => q.eq("id", clean(p.id)));
      if (!req || req.status !== "pending") fail("La solicitud ya fue atendida o no existe.");
      if (p.decision === "approve") {
        const target = await one("subjects", q => q.eq("id", req.subject_id));
        if (!target) fail("La asignatura ya no existe.");
        await remove("subjects", target.id);
        await patch("subject_deletion_requests", req.id, { status:"approved", reviewed_by:u.id, reviewed_by_username:u.username, reviewed_at:now() });
        return { ok:true, status:"approved" };
      }
      if (p.decision !== "reject") fail("Decisión no válida.");
      await patch("subject_deletion_requests", req.id, { status:"rejected", reviewed_by:u.id, reviewed_by_username:u.username, reviewed_at:now() });
      return { ok:true, status:"rejected" };
    }
    case "resetStudentProgress": {
      if (!isTechnology(u)) fail("Solo la cuenta de Tecnología puede restablecer el progreso de estudiantes.");
      const sid = clean(p.asigId), username = clean(p.usuario).toLowerCase();
      if (!sid || !username) fail("Selecciona una asignatura y un estudiante.");
      await subject(sid);
      const student = await one("app_users", q => q.eq("username", username).eq("role", "estudiante"));
      if (!student) fail("Estudiante no encontrado.");
      const enrollment = await one("enrollments", q => q.eq("subject_id", sid).eq("student_username", username));
      if (!enrollment) fail("El estudiante no está matriculado en esta asignatura.");
      const { data: deleted, error } = await db.rpc("reset_student_subject_progress", { p_subject_id: sid, p_student_username: username });
      if (error) throw error;
      return { ok: true, usuario: username, eliminados: deleted || {} };
    }
    case "getMatriculados": {
      await subjectAccess(u, p.asigId);
      const isIBContext = clean(p.programCode || p.auth?.programCode) === "ib";
      if (isIBContext) {
        const groupIds = await ibGroupIdsFor(u, p.asigId, clean(p.groupId));
        if (!groupIds.length) return [];
        const memberships = await rows("program_group_students", q => q.in("group_id", groupIds));
        const usernames = [...new Set(memberships.map(x => x.student_username))];
        const students = usernames.length ? await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "ib").in("username", usernames).order("full_name")) : [];
        const groups = await rows("program_groups", q => q.in("id", groupIds));
        return students.map(x => ({ ...mapUser(x), grupo: groups.filter(g => memberships.some(m => m.group_id === g.id && m.student_username === x.username)).map(g => g.name).join(", ") }));
      }
      const ms = await rows("enrollments", q => q.eq("subject_id", p.asigId));
      if (!ms.length) return [];
      return (await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral").in("username", ms.map(x => x.student_username)))).map(mapUser);
    }
    case "matricular": {
      requireStudentAdmin(u); await subjectAccess(u, p.asigId); let n = 0;
      for (const username of (p.usuarios || [])) {
        const e = await one("app_users", q => q.eq("username", username).eq("role", "estudiante"));
        if (!e || e.program_code !== "pastoral") continue;
        const exists = await one("enrollments", q => q.eq("subject_id", p.asigId).eq("student_username", e.username));
        if (!exists) { await insert("enrollments", { id: uid("m"), subject_id: p.asigId, student_username: e.username, group_name: e.group_name || "" }); n++; }
      }
      return { n };
    }
    case "matricularGrupo": {
      requireStudentAdmin(u); await subjectAccess(u, p.asigId); let n = 0;
      const es = await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral").eq("group_name", p.grupo).eq("status", "Activo"));
      for (const e of es) {
        const exists = await one("enrollments", q => q.eq("subject_id", p.asigId).eq("student_username", e.username));
        if (!exists) { await insert("enrollments", { id: uid("m"), subject_id: p.asigId, student_username: e.username, group_name: e.group_name || "" }); n++; }
      }
      return { n };
    }
    case "desmatricularGrupo": {
      requireStudentAdmin(u);
      const sid = clean(p.asigId), group = clean(p.grupo);
      if (!sid || !group) fail("Selecciona una asignatura y un grupo.");
      await subject(sid);
      const { data, error } = await db.from("enrollments")
        .delete()
        .eq("subject_id", sid)
        .eq("group_name", group)
        .select("id");
      if (error) throw error;
      return { ok: true, grupo: group, eliminados: data?.length || 0 };
    }
    case "desmatricular": {
      requireStudentAdmin(u);
      await subject(p.asigId);
      const { error } = await db.from("enrollments").delete().eq("subject_id", p.asigId).eq("student_username", p.usuario);
      if (error) throw error; return { ok: true };
    }
    case "getPestanas": {
      await enrolled(u, p.asigId);
      let q = db.from("modules").select("*").eq("subject_id", p.asigId).order("sort_order");
      if (!p.todas) q = q.eq("visible", true);
      const { data, error } = await q; if (error) throw error; return (data || []).map(mapModule);
    }
    case "uploadResource": {
      await subjectAccess(u, p.asigId);
      const uploaded = await uploadResourceToRepository(clean(p.asigId), clean(p.filename), clean(p.mime), clean(p.base64));
      return uploaded;
    }
    case "savePestana": {
      const t = p.pesta || {}; await subjectAccess(u, t.asignaturaId);
      const value = { title: t.titulo || "Nuevo módulo", icon: t.icono || "fa-book", kind: t.tipo || "contenido", content: t.contenido || "", visible: t.visible !== false };
      if (t.id) { const r = await patch("modules", t.id, value); if (!r) fail("Módulo no encontrado."); }
      else {
        const old = await rows("modules", q => q.eq("subject_id", t.asignaturaId));
        await insert("modules", { id: uid("p"), subject_id: t.asignaturaId, ...value, sort_order: old.reduce((m, x) => Math.max(m, x.sort_order || 0), 0) + 1 });
      }
      return { ok: true };
    }
    case "deletePestana": {
      const mod = await one("modules", q => q.eq("id", p.id)); if (!mod) fail("Módulo no encontrado.");
      await subjectAccess(u, mod.subject_id); await remove("modules", p.id);
      await db.from("progress").delete().eq("item_type", "pestaña").eq("item_id", p.id);
      return { ok: true };
    }
    case "moverPestana": {
      const mod = await one("modules", q => q.eq("id", p.id)); if (!mod) fail("Módulo no encontrado.");
      await subjectAccess(u, mod.subject_id);
      const all = await rows("modules", q => q.eq("subject_id", mod.subject_id).order("sort_order"));
      const i = all.findIndex(x => x.id === mod.id), j = i + (p.dir === "up" ? -1 : 1);
      if (j >= 0 && j < all.length) {
        await patch("modules", all[i].id, { sort_order: all[j].sort_order });
        await patch("modules", all[j].id, { sort_order: all[i].sort_order });
      }
      return { ok: true };
    }
    case "getExamenes": {
      await enrolled(u, p.asigId);
      let q = db.from("exams").select("*").eq("subject_id", p.asigId).order("created_at");
      if (!p.todas) q = q.eq("visible", true);
      const { data, error } = await q; if (error) throw error;
      const out = [];
      for (const e of (data || [])) {
        const qs = await rows("questions", x => x.eq("exam_id", e.id));
        out.push({ ...mapExam(e), nPreg: qs.length });
      }
      return out;
    }
    case "getExamen": {
      const ex = await one("exams", q => q.eq("id", p.id)); if (!ex) fail("Examen no encontrado.");
      await enrolled(u, ex.subject_id);
      const qs = await rows("questions", q => q.eq("exam_id", ex.id).order("sort_order"));
      // Consultar/abrir el examen nunca debe iniciar ni reactivar el reloj.
      // La sesión solo se obtiene mediante iniciarIntento, tras pulsar el botón.
      const sesionExamen: any = null;
      return { ...mapExam(ex), sesionExamen, preguntas: qs.map(q => mapQuestion(q, u.role !== "estudiante")) };
    }
    case "iniciarIntento": {
      if (u.role !== "estudiante") fail("Solo un estudiante puede iniciar este examen.");
      const ex = await one("exams", q => q.eq("id", p.examenId).eq("visible", true)); if (!ex) fail("Examen no encontrado.");
      await enrolled(u, ex.subject_id);
      if (ex.time_limit_minutes == null) fail("Este examen no tiene un límite de tiempo.");
      const attempts = await rows("exam_attempts", q => q.eq("exam_id", ex.id).eq("student_username", u.username));
      if (attempts.length && !ex.allow_retake) fail("Este examen ya fue entregado y no admite otro intento.");
      const sessions = await rows("exam_attempt_sessions", q => q.eq("exam_id", ex.id).eq("student_username", u.username).order("started_at", { ascending: false }));
      const nowMs = Date.now();
      const expectedDurationMs = Number(ex.time_limit_minutes) * 60000;
      // Solo se puede reanudar una sesión vigente si fue creada con el mismo
      // límite que tiene el examen ahora. Si el profesor cambió la duración,
      // la sesión anterior queda obsoleta y no debe consumir el nuevo intento.
      const active = sessions.find(x => {
        if (x.completed_at) return false;
        const startedMs = new Date(x.started_at).getTime();
        const expiresMs = new Date(x.expires_at).getTime();
        const storedDurationMs = expiresMs - startedMs;
        const durationMatches = Number.isFinite(storedDurationMs) &&
          Math.abs(storedDurationMs - expectedDurationMs) <= 1500;
        return durationMatches && expiresMs > nowMs;
      });
      if (active) {
        const restanteMs = Math.max(0, new Date(active.expires_at).getTime() - Date.now());
        return { inicia: active.started_at, vence: active.expires_at, restanteMs };
      }

      // Cerrar sesiones abiertas vencidas o creadas con otro límite de tiempo.
      // Así nunca se hereda un contador viejo al volver a comenzar el examen.
      const obsolete = sessions.filter(x => !x.completed_at);
      for (const session of obsolete) {
        await patch("exam_attempt_sessions", session.id, { completed_at: new Date(nowMs).toISOString() });
      }

      const started = new Date(nowMs);
      const expires = new Date(nowMs + expectedDurationMs);
      const session = await insert("exam_attempt_sessions", { id: uid("es"), exam_id: ex.id, student_username: u.username, started_at: started.toISOString(), expires_at: expires.toISOString(), completed_at: null });
      const restanteMs = Math.max(0, new Date(session.expires_at).getTime() - Date.now());
      return { inicia: session.started_at, vence: session.expires_at, restanteMs };
    }
    case "saveExamen": {
      const ex = p.examen || {};
      if (!clean(ex.titulo)) fail("El examen necesita un título.");
      let id = ex.id;
      let existing: any = null;
      let existingAttempts: any[] = [];
      if (id) {
        existing = await one("exams", q => q.eq("id", id));
        if (!existing) fail("Examen no encontrado.");
        await subjectAccess(u, existing.subject_id);
        existingAttempts = await rows("exam_attempts", q => q.eq("exam_id", id));
      } else {
        await subjectAccess(u, ex.asignaturaId);
        id = uid("x");
      }
      const qs = (ex.preguntas || []).map((q: any, i: number) => {
        const kind = q.tipo || "sm";
        if (!["sm", "vf", "red"].includes(kind)) fail("Solo se permiten selección múltiple, verdadero o falso y redacción. Revisa la pregunta " + (i + 1) + ".");
        const prompt = String(q.texto || "").trim();
        if (!prompt) fail("La pregunta " + (i + 1) + " necesita un enunciado.");
        const points = Number(q.puntos || 1);
        if (!Number.isFinite(points) || points <= 0 || points > 100) fail("La puntuación de la pregunta " + (i + 1) + " no es válida.");
        let options: string[] = [];
        let correct = 0;
        let metadata: any = {};
        if (kind === "vf") {
          options = ["Verdadero", "Falso"];
          correct = Number(q.correcta);
          if (![0, 1].includes(correct)) fail("Selecciona la respuesta correcta de verdadero o falso en la pregunta " + (i + 1) + ".");
        } else if (kind === "sm") {
          options = Array.isArray(q.opciones) ? q.opciones.map((v: any) => String(v || "").trim()) : [];
          if (options.length < 2 || options.some((v: string) => !v)) fail("La pregunta de selección múltiple " + (i + 1) + " necesita al menos dos opciones completas.");
          if (new Set(options.map((v: string) => v.toLocaleLowerCase())).size !== options.length) fail("La pregunta de selección múltiple " + (i + 1) + " contiene opciones duplicadas.");
          correct = Number(q.correcta);
          if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) fail("Selecciona la respuesta correcta de la pregunta " + (i + 1) + ".");
        } else {
          metadata = { rubric: String(q.metadata?.rubric || "").trim().slice(0, 4000) };
        }
        return { id: uid("q"), exam_id: id, kind, prompt, options, correct_answer: correct, metadata, points, sort_order: i + 1 };
      });
      if (!qs.length) fail("Añade al menos una pregunta al examen.");
      const timeLimit = ex.tiempoLimiteMinutos == null || ex.tiempoLimiteMinutos === "" ? null : Number(ex.tiempoLimiteMinutos);
      if (timeLimit !== null && (!Number.isInteger(timeLimit) || timeLimit < 1 || timeLimit > 1440)) fail("El tiempo límite debe estar entre 1 y 600 minutos, o dejarse vacío.");
      const examSettings = { title: ex.titulo, description: ex.descripcion || "", visible: ex.visible !== false, allow_retake: ex.permitirReintento === true, time_limit_minutes: timeLimit };
      if (existing && existingAttempts.length) {
        const oldQuestions = await rows("questions", q => q.eq("exam_id", id).order("sort_order"));
        const unchanged = oldQuestions.length === qs.length && qs.every((next: any, i: number) => {
          const old = oldQuestions[i];
          return old.kind === next.kind &&
            old.prompt === next.prompt &&
            stableAssessmentJson(old.options || []) === stableAssessmentJson(next.options || []) &&
            Number(old.correct_answer || 0) === Number(next.correct_answer || 0) &&
            stableAssessmentJson(old.metadata || {}) === stableAssessmentJson(next.metadata || {}) &&
            Number(old.points || 0) === Number(next.points || 0) &&
            Number(old.sort_order || 0) === Number(next.sort_order || 0);
        });
        if (!unchanged) fail("Este examen ya tiene entregas. No se pueden modificar sus preguntas; duplica el examen para crear una nueva versión y conservar las calificaciones anteriores.");
        await patch("exams", id, examSettings);
        return { id };
      }
      if (existing) {
        await patch("exams", id, examSettings);
        const { error: deleteError } = await db.from("questions").delete().eq("exam_id", id);
        if (deleteError) throw deleteError;
      } else {
        await insert("exams", { id, subject_id: ex.asignaturaId, ...examSettings });
      }
      const { error } = await db.from("questions").insert(qs);
      if (error) throw error;
      return { id };
    }
    case "deleteExamen": {
      const ex = await one("exams", q => q.eq("id", p.id)); if (!ex) fail("Examen no encontrado.");
      await subjectAccess(u, ex.subject_id); await remove("exams", p.id); return { ok: true };
    }
    case "enviarIntento": {
      if (u.role !== "estudiante") fail("Solo un estudiante puede entregar este examen.");
      const ex = await one("exams", q => q.eq("id", p.examenId).eq("visible", true)); if (!ex) fail("Examen no encontrado.");
      await enrolled(u, ex.subject_id);
      const priorAttempts = await rows("exam_attempts", q => q.eq("exam_id", ex.id).eq("student_username", u.username));
      if (priorAttempts.length && !ex.allow_retake) fail("Este examen permite una sola oportunidad y ya fue entregado.");
      let activeSession: any = null;
      if (ex.time_limit_minutes != null) {
        const sessions = await rows("exam_attempt_sessions", q => q.eq("exam_id", ex.id).eq("student_username", u.username).order("started_at", { ascending: false }));
        activeSession = sessions.find(x => !x.completed_at);
        if (!activeSession) fail("No hay un tiempo de examen activo. Abre el examen nuevamente.");
        const expiredByMs = Date.now() - new Date(activeSession.expires_at).getTime();
        // La entrega automática solo se admite al vencer el contador (con
        // 5 s de margen de reloj) y tiene 2 min para completar la petición de red.
        if (p.autoEntregaPorTiempo === true && expiredByMs < -5000) {
          fail("La entrega automática se inició antes de terminar el tiempo.");
        }
        if (expiredByMs > 0 && !(p.autoEntregaPorTiempo === true && expiredByMs <= 120000)) {
          fail("El tiempo disponible para este examen ha terminado. La entrega automática ya no está disponible; contacta al profesor.");
        }
      }
      const qs = await rows("questions", q => q.eq("exam_id", ex.id).order("sort_order"));
      const answers = Array.isArray(p.respuestas) ? p.respuestas : [];
      if (!qs.length || answers.length !== qs.length) fail("No se recibieron todas las respuestas del examen.");
      const automaticTimeout = p.autoEntregaPorTiempo === true;
      for (let i = 0; i < qs.length; i++) {
        const question = qs[i], kind = question.kind;
        if (!["sm", "vf", "red"].includes(kind)) fail("El examen contiene una pregunta antigua no permitida. El profesor debe actualizarla antes de recibir entregas.");
        if (kind === "red") {
          const written = typeof answers[i] === "string" ? answers[i].trim() : "";
          if (!automaticTimeout && written.length < 10) fail("Completa la redacción de la pregunta " + (i + 1) + " (mínimo 10 caracteres).");
          if (written.length > 12000) fail("La redacción no puede superar 12 000 caracteres.");
          answers[i] = written;
        } else {
          const selected = answers[i] === null || answers[i] === undefined || answers[i] === "" ? NaN : Number(answers[i]);
          const options = kind === "vf" ? ["Verdadero", "Falso"] : (Array.isArray(question.options) ? question.options : []);
          if (automaticTimeout && !Number.isFinite(selected)) { answers[i] = null; continue; }
          if (!Number.isInteger(selected) || selected < 0 || selected >= options.length) fail("Selecciona una respuesta válida en la pregunta " + (i + 1) + ".");
          answers[i] = selected;
        }
      }
      let score = 0;
      const total = qs.reduce((sum, q) => sum + Number(q.points || 0), 0);
      const autoTotal = qs.filter(q => q.kind !== "red").reduce((sum, q) => sum + Number(q.points || 0), 0);
      let pending = false;
      const detail = qs.map((q, i) => {
        const raw = answers[i] ?? null, kind = q.kind;
        let ok: boolean | null = false, earned = 0;
        if (kind === "red") { pending = true; ok = null; }
        else {
          const selected = Number(raw);
          ok = Number.isInteger(selected) && selected === Number(q.correct_answer);
          if (ok) earned = Number(q.points || 0);
        }
        score += earned;
        return { preguntaId: q.id, tipo: kind, texto: q.prompt, respuesta: raw, opciones: q.options, metadata: {}, correcta: kind === "sm" || kind === "vf" ? Number(q.correct_answer) : null, ok, puntos: Number(q.points || 0), obtenido: earned };
      });
      const attempt = await insert("exam_attempts", { id: uid("i"), exam_id: ex.id, student_username: u.username, student_name: u.full_name, score, total, answers, review_status: pending ? "pending" : "graded" });
      if (activeSession) await patch("exam_attempt_sessions", activeSession.id, { completed_at: now() });
      const old = await one("progress", q => q.eq("subject_id", ex.subject_id).eq("student_username", u.username).eq("item_type", "examen").eq("item_id", ex.id));
      if (old) await patch("progress", old.id, { completed: true, updated_at: now() });
      else await insert("progress", { id: uid("g"), subject_id: ex.subject_id, student_username: u.username, student_name: u.full_name, item_type: "examen", item_id: ex.id, completed: true });
      return { intentoId: attempt.id, puntaje: score, total, totalAutomatico: autoTotal, pendienteRevision: pending, pct: autoTotal ? Math.round(score / autoTotal * 100) : 0, detalle: detail };
    }
    case "getIntentos": {
      const ex = await one("exams", q => q.eq("id", p.examenId)); if (!ex) fail("Examen no encontrado.");
      await subjectAccess(u, ex.subject_id);
      const attempts = await rows("exam_attempts", q => q.eq("exam_id", p.examenId).order("attempted_at", { ascending: false }));
      const scoped = await filterIBAttempts(u, ex.subject_id, attempts, clean(p.programCode || p.auth?.programCode));
      return scoped.map(x => ({ id: x.id, examenId: x.exam_id, usuario: x.student_username, nombre: x.student_name, fecha: x.attempted_at, puntaje: x.review_status === "graded" && x.reviewed_score !== null ? x.reviewed_score : x.score, puntajeAutomatico: x.score, total: x.total, estadoRevision: x.review_status || "graded", notaFinal: x.reviewed_score, comentario: x.feedback }));
    }
    case "getIntentoDetalle": {
      const attempt = await one("exam_attempts", q => q.eq("id", p.intentoId)); if (!attempt) fail("Intento no encontrado.");
      const ex = await one("exams", q => q.eq("id", attempt.exam_id)); if (!ex) fail("Examen no encontrado.");
      await subjectAccess(u, ex.subject_id);
      await assertIBAttemptScope(u, ex.subject_id, attempt.student_username, clean(p.programCode || p.auth?.programCode));
      const qs = await rows("questions", q => q.eq("exam_id", ex.id).order("sort_order"));
      return { intento: { id: attempt.id, examenId: ex.id, usuario: attempt.student_username, nombre: attempt.student_name, fecha: attempt.attempted_at, puntaje: Number(attempt.score), total: Number(attempt.total), estadoRevision: attempt.review_status || "graded", notaFinal: attempt.reviewed_score, comentario: attempt.feedback, respuestas: qs.map((q, i) => ({ preguntaId: q.id, respuesta: (attempt.answers || [])[i] ?? null })) }, preguntas: qs.map(q => mapQuestion(q, true)) };
    }
    case "revisarIntento": {
      const attempt = await one("exam_attempts", q => q.eq("id", p.intentoId)); if (!attempt) fail("Intento no encontrado.");
      const ex = await one("exams", q => q.eq("id", attempt.exam_id)); if (!ex) fail("Examen no encontrado.");
      await subjectAccess(u, ex.subject_id);
      await assertIBAttemptScope(u, ex.subject_id, attempt.student_username, clean(p.programCode || p.auth?.programCode));
      if ((attempt.review_status || "graded") !== "pending") fail("Este intento ya fue revisado.");
      const qs = await rows("questions", q => q.eq("exam_id", ex.id).order("sort_order"));
      const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
      const autoScore = Number(attempt.score || 0);
      let manualScore = 0, manualTotal = 0;
      for (let i = 0; i < qs.length; i++) {
        const q = qs[i]; if (q.kind !== "red") continue;
        const max = Number(q.points || 0); manualTotal += max;
        const item = (p.calificaciones || []).find((x: any) => x.preguntaId === q.id);
        const awarded = Number(item?.puntos ?? 0);
        if (!Number.isFinite(awarded) || awarded < 0 || awarded > max) fail("La puntuación de cada respuesta debe estar entre 0 y " + max + ".");
        manualScore += awarded;
      }
      const finalScore = autoScore + manualScore;
      await patch("exam_attempts", attempt.id, { reviewed_score: finalScore, review_status: "graded", reviewed_at: now(), reviewed_by: u.username, feedback: clean(p.comentario || "").slice(0, 4000) });
      return { ok: true, puntaje: finalScore, total: Number(attempt.total), pct: Number(attempt.total) ? Math.round(finalScore / Number(attempt.total) * 100) : 0 };
    }
    case "getIntentosAsig": {
      await subjectAccess(u, p.asigId);
      const exs = await rows("exams", q => q.eq("subject_id", p.asigId));
      if (!exs.length) return [];
      let ats = await rows("exam_attempts", q => q.in("exam_id", exs.map(x => x.id)).order("attempted_at", { ascending: false }));
      ats = await filterIBAttempts(u, p.asigId, ats, clean(p.programCode || p.auth?.programCode), clean(p.groupId));
      return ats.map(x => ({ id: x.id, examenId: x.exam_id, usuario: x.student_username, nombre: x.student_name, fecha: x.attempted_at, puntaje: x.review_status === "graded" && x.reviewed_score !== null ? x.reviewed_score : x.score, puntajeAutomatico: x.score, total: x.total, estadoRevision: x.review_status || "graded" }));
    }

    case "getGradebook": {
      const sid=clean(p.asigId), program=clean(p.programCode||p.auth?.programCode)||"pastoral";
      return await buildGradebook(u,sid,program,clean(p.groupId));
    }
    case "saveGradeItem": {
      const v=p.item||{}, sid=clean(v.asigId||p.asigId);
      await subjectAccess(u,sid);
      const title=clean(v.titulo), kind=clean(v.tipo||"manual"), max=Number(v.maximo), weight=Number(v.peso);
      if(!title) fail("Escribe el nombre de la evaluación.");
      if(!["manual","exam","exam_group"].includes(kind)) fail("Tipo de evaluación no válido.");
      if(!Number.isFinite(max)||max<=0||max>10000||!Number.isFinite(weight)||weight<0||weight>100) fail("Revisa la escala y la ponderación.");
      const mode=v.modo==="direct"?"direct":"weighted";
      if(mode==="direct"&&(Math.abs(max-weight)>0.001)) fail("En una evaluación directa, la escala y el peso deben ser iguales.");
      let examId=null;
      if(kind==="exam"){examId=clean(v.examenId);const ex=await one("exams",q=>q.eq("id",examId).eq("subject_id",sid));if(!ex)fail("El examen seleccionado no pertenece a esta asignatura.");}
      if(kind==="exam_group"&&!(await rows("exams",q=>q.eq("subject_id",sid))).length)fail("Esta asignatura todavía no tiene exámenes.");
      const existing=clean(v.id);
      const others=await rows("subject_grade_items",q=>q.eq("subject_id",sid).eq("active",true));
      const total=others.filter(x=>x.id!==existing).reduce((s,x)=>s+Number(x.weight_points||0),0)+weight;
      if(total>100.001)fail("La ponderación total supera 100 puntos. Ajusta el peso de otra evaluación.");
      if(existing){const oldItem=await one("subject_grade_items",q=>q.eq("id",existing).eq("subject_id",sid));if(!oldItem)fail("Evaluación no encontrada.");await patch("subject_grade_items",existing,{title,kind,exam_id:examId,max_score:max,weight_points:weight,formula_mode:mode,updated_at:now()});}
      else {if(kind==="exam"&&others.some(x=>x.exam_id===examId))fail("Este examen ya está vinculado a las evaluaciones.");
      if(kind==="exam_group"&&others.some(x=>x.kind==="exam_group"&&x.id!==existing))fail("Ya existe una categoría que agrupa todos los exámenes de esta asignatura.");await insert("subject_grade_items",{id:uid("ev"),subject_id:sid,title,kind,exam_id:examId,max_score:max,weight_points:weight,formula_mode:mode,sort_order:others.reduce((m,x)=>Math.max(m,Number(x.sort_order)||0),0)+1,created_by:u.username});}
      return {ok:true};
    }
    case "deleteGradeItem": {
      const item=await one("subject_grade_items",q=>q.eq("id",clean(p.id)));if(!item)fail("Evaluación no encontrada.");
      await subjectAccess(u,item.subject_id);
      if(item.kind==="exam") {await patch("subject_grade_items",item.id,{active:false,updated_at:now()});}
      else await remove("subject_grade_items",item.id);
      return {ok:true};
    }
    case "saveGradeScore": {
      const item=await one("subject_grade_items",q=>q.eq("id",clean(p.itemId)).eq("kind","manual").eq("active",true));if(!item)fail("Evaluación manual no encontrada.");
      await subjectAccess(u,item.subject_id);
      const username=clean(p.usuario).toLowerCase(), score=Number(p.nota);
      if(!Number.isFinite(score)||score<0||score>Number(item.max_score))fail("La nota debe estar entre 0 y "+item.max_score+".");
      const students=await gradebookStudentNames(u,item.subject_id,clean(p.programCode)||"pastoral",clean(p.groupId));
      if(!students.some(x=>x.usuario===username))fail("El estudiante no está matriculado en esta asignatura o grupo.");
      const oldScore=await one("subject_grade_scores",q=>q.eq("item_id",item.id).eq("student_username",username));
      const value={score,feedback:clean(p.comentario).slice(0,1000),updated_by:u.username,updated_at:now()};
      if(oldScore)await patch("subject_grade_scores",oldScore.id,value);else await insert("subject_grade_scores",{id:uid("gs"),item_id:item.id,subject_id:item.subject_id,student_username:username,...value});

      // Cada cambio manual recalcula el acumulado oficial si el curso ya fue cerrado.
      // La nota de examen final manual también sincroniza su campo independiente.
      const program=clean(p.programCode)||"pastoral";
      const book=await buildGradebook(u,item.subject_id,program,clean(p.groupId));
      const student=book.students.find(x=>x.usuario===username);
      const oldFinal=await one("subject_grade_final_records",q=>q.eq("subject_id",item.subject_id).eq("student_username",username));
      const isFinalManual=/examen.*final|final.*examen/i.test(clean(item.title).normalize("NFD").replace(/[\\u0300-\\u036f]/g," "));
      const finalValue:any={course_final_score:student?.notaCurso??null,finalized_by:u.username};
      if(isFinalManual) finalValue.final_exam_score=Math.round((score/Number(item.max_score))*10000)/100;
      if(oldFinal) {
        await patch("subject_grade_final_records",oldFinal.id,finalValue);
      } else if(isFinalManual) {
        await insert("subject_grade_final_records",{
          id:uid("gf"),subject_id:item.subject_id,student_username:username,
          final_exam_id:null,final_exam_score:finalValue.final_exam_score,course_final_score:student?.notaCurso??null,
          convocatoria:1,exam_date:null,exam_signature:"",finalized_at:null,finalized_by:u.username,notes:""
        });
      }
      return {ok:true,notaCurso:student?.notaCurso??null};
    }
    case "saveFinalGradeRecord": {
      const sid=clean(p.asigId),username=clean(p.usuario).toLowerCase();
      await subjectAccess(u,sid);
      const students=await gradebookStudentNames(u,sid,clean(p.programCode)||"pastoral",clean(p.groupId));
      if(!students.some(x=>x.usuario===username))fail("El estudiante no pertenece a esta asignatura/grupo.");
      const examId=clean(p.examenId)||null;
      let score=p.notaExamen==null||p.notaExamen===""?null:Number(p.notaExamen);
      if(examId){
        const ex=await one("exams",q=>q.eq("id",examId).eq("subject_id",sid));if(!ex)fail("El examen seleccionado no pertenece a esta asignatura.");
        const attempts=await rows("exam_attempts",q=>q.eq("exam_id",examId).eq("student_username",username).eq("review_status","graded").order("attempted_at",{ascending:false}));
        let best:any=null;for(const a of attempts){const total=Number(a.total||0),n=Number(a.reviewed_score!==null?a.reviewed_score:a.score);if(total>0&&(!best||n/total>best.n/best.total))best={n,total};}
        if(!best)fail("El estudiante todavía no tiene una calificación definitiva en ese examen.");
        score=Math.round(best.n/best.total*10000)/100;
      }
      const call=Number(p.convocatoria||1);
      if(score!==null&&(!Number.isFinite(score)||score<0||score>100))fail("La nota del examen final debe estar entre 0 y 100.");
      if(![1,2,3].includes(call))fail("Convocatoria no válida.");
      // Una nota manual del examen final también alimenta la evaluación
      // homónima del libro, para que el acumulado no requiera otra entrada.
      if(score!==null){
        const manualItems=await rows("subject_grade_items",q=>q.eq("subject_id",sid).eq("kind","manual").eq("active",true));
        const finalItem=manualItems.find(x=>/examen.*final|final.*examen/i.test(clean(x.title).normalize("NFD").replace(/[\\u0300-\\u036f]/g," ")));
        if(finalItem){
          const itemScore=Math.round((score/100)*Number(finalItem.max_score)*100)/100;
          const oldItemScore=await one("subject_grade_scores",q=>q.eq("item_id",finalItem.id).eq("student_username",username));
          const itemValue={score:itemScore,feedback:"",updated_by:u.username,updated_at:now()};
          if(oldItemScore)await patch("subject_grade_scores",oldItemScore.id,itemValue);
          else await insert("subject_grade_scores",{id:uid("gs"),item_id:finalItem.id,subject_id:sid,student_username:username,...itemValue});
        }
      }
      const book=await buildGradebook(u,sid,clean(p.programCode)||"pastoral",clean(p.groupId));
      const student=book.students.find(x=>x.usuario===username);
      const old=await one("subject_grade_final_records",q=>q.eq("subject_id",sid).eq("student_username",username));
      const value={final_exam_id:examId,final_exam_score:score,course_final_score:student?.notaCurso??null,convocatoria:call,exam_date:clean(p.fecha)||null,exam_signature:clean(p.firma).slice(0,200),finalized_at:now(),finalized_by:u.username,notes:clean(p.observaciones).slice(0,1000)};
      if(old)await patch("subject_grade_final_records",old.id,value);else await insert("subject_grade_final_records",{id:uid("gf"),subject_id:sid,student_username:username,...value});
      return {ok:true,notaCurso:student?.notaCurso??null};
    }
    case "getStudentTranscript": {
      requireStaff(u);
      const username=clean(p.usuario).toLowerCase();
      const student=await one("app_users",q=>q.eq("username",username).eq("role","estudiante"));
      if(!student)fail("Estudiante no encontrado.");
      let subjects:any[]=[];
      if(student.program_code==="ib"){
        const memberships=await rows("program_group_students",q=>q.eq("student_username",username));
        let groupIds=memberships.map(x=>x.group_id);
        if(isIBDirector(u)){const allowed=await ibGroupIdsFor(u);groupIds=groupIds.filter(id=>allowed.includes(id));if(!groupIds.length)fail("No tienes acceso al expediente de este estudiante.");}
        if(u.role==="profesor"){const assigned=await rows("program_group_subjects",q=>q.eq("professor_username",u.username).eq("active",true));const allowedSubjects=new Set(assigned.map(x=>x.subject_id));}
        const links=groupIds.length?await rows("program_group_subjects",q=>q.in("group_id",groupIds)):[];const ids=[...new Set(links.map(x=>x.subject_id))];
        subjects=ids.length?await rows("subjects",q=>q.in("id",ids)): [];
        if(u.role==="profesor"){const assigned=await rows("program_group_subjects",q=>q.eq("professor_username",u.username));const allowed=new Set(assigned.map(x=>x.subject_id));subjects=subjects.filter(x=>allowed.has(x.id));}
      } else {
        const enrolls=await rows("enrollments",q=>q.eq("student_username",username));
        subjects=enrolls.length?await rows("subjects",q=>q.in("id",enrolls.map(x=>x.subject_id))):[];
        if(u.role==="profesor")subjects=subjects.filter(x=>x.professor_username===u.username||x.professor2_username===u.username);
      }
      const result=[];
      for(const s of subjects){
        const items=await rows("subject_grade_items",q=>q.eq("subject_id",s.id).eq("active",true).order("sort_order"));
        const manual=items.filter(x=>x.kind==="manual");
        const grades=manual.length?await rows("subject_grade_scores",q=>q.in("item_id",manual.map(x=>x.id)).eq("student_username",username)):[];
        const examItems=items.filter(x=>x.kind==="exam"&&x.exam_id);
        const allExams=items.some(x=>x.kind==="exam_group")?await rows("exams",q=>q.eq("subject_id",s.id)):[];
        const examIds=[...new Set([...examItems.map(x=>x.exam_id),...allExams.map(x=>x.id)])];
        const attempts=examIds.length?await rows("exam_attempts",q=>q.eq("student_username",username).in("exam_id",examIds).eq("review_status","graded")):[];
        let earned=0,weight=0;const evaluations=[];
        for(const it of items){weight+=Number(it.weight_points||0);let score:any=null;
          if(it.kind==="manual"){const g=grades.find(x=>x.item_id===it.id);if(g)score=Number(g.score);}
          else if(it.kind==="exam_group"){const best=new Map<string,number>();for(const a of attempts){const n=Number(a.reviewed_score!==null?a.reviewed_score:a.score),t=Number(a.total||0);if(t<=0)continue;const pct=n/t*100;if(!best.has(a.exam_id)||pct>best.get(a.exam_id)!)best.set(a.exam_id,pct);}if(best.size)score=[...best.values()].reduce((s,x)=>s+x,0)/best.size;}
          else {const arr=attempts.filter(x=>x.exam_id===it.exam_id);for(const a of arr){const n=Number(a.reviewed_score!==null?a.reviewed_score:a.score),t=Number(a.total||0);if(t>0&&(score===null||n/t*100>score))score=n/t*100;}}
          const points=score===null?0:score/Number(it.max_score)*Number(it.weight_points||0);earned+=points;
          evaluations.push({titulo:it.title,nota:score===null?null:Math.round(score*100)/100,puntos:Math.round(points*100)/100,peso:Number(it.weight_points||0)});
        }
        const final=await one("subject_grade_final_records",q=>q.eq("subject_id",s.id).eq("student_username",username));
        const manualFinal=evaluations.find(e=>/examen.*final|final.*examen/i.test(String(e.titulo||"")));
        const finalScoreFromEvaluation=manualFinal?.nota==null?null:Number(manualFinal.nota);
        const storedFinal=final?.final_exam_score==null?null:(Number(final.final_exam_score)>=0&&Number(final.final_exam_score)<=1?Number(final.final_exam_score)*100:Number(final.final_exam_score));
        result.push({asignatura:s.name,asigId:s.id,estado:"Cursada",evaluaciones,notaCurso:Math.round(earned*100)/100,notaCursoRegistrada:final?.course_final_score==null?Math.round(earned*100)/100:(Number(final.course_final_score)>=0&&Number(final.course_final_score)<=1?Number(final.course_final_score)*100:Number(final.course_final_score)),pesoConfigurado:weight,notaExamenFinal:storedFinal??finalScoreFromEvaluation,convocatoria:final?.convocatoria??null,fechaExamen:final?.exam_date??null});
      }
      if(!result.length)fail("No tienes acceso al expediente de este estudiante o no hay asignaturas cursadas disponibles.");
      return {estudiante:{nombre:student.full_name,usuario:student.username,grupo:student.group_name||"",programa:student.program_code},asignaturas:result};
    }
    case "getProgreso": {
      if (u.role === "estudiante") {
        await enrolled(u, p.asigId);
        return (await rows("progress", q => q.eq("subject_id", p.asigId).eq("student_username", u.username))).map(mapProgress);
      }
      await subjectAccess(u, p.asigId);
      const isIBContext = isIBDirector(u) || clean(p.programCode || p.auth?.programCode) === "ib";
      if (isIBContext) {
        const groupIds = await ibGroupIdsFor(u, p.asigId, clean(p.groupId));
        const usernames = await ibStudentUsernames(groupIds);
        if (!usernames.length) return [];
        return (await rows("progress", q => q.eq("subject_id", p.asigId).in("student_username", usernames))).map(mapProgress);
      }
      const pastoralStudents = await rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral"));
      if (!pastoralStudents.length) return [];
      return (await rows("progress", q => q.eq("subject_id", p.asigId).in("student_username", pastoralStudents.map(x => x.username)))).map(mapProgress);
    }
    case "setProgreso": {
      if (u.role !== "estudiante") fail("Solo los estudiantes pueden actualizar su progreso.");
      await enrolled(u, p.asigId);
      const moduleId = clean(p.moduleId), pageIndex = Number(p.pageIndex);
      if (p.tipo !== "pagina" || !moduleId || !Number.isInteger(pageIndex) || pageIndex < 0) fail("Parte del módulo no válida.");
      const mod = await one("modules", q => q.eq("id", moduleId).eq("subject_id", p.asigId).eq("visible", true));
      if (!mod) fail("El módulo no está disponible en esta asignatura.");
      let count = 1;
      if (["leccion", "recursos", "vocabulario"].includes(mod.kind)) {
        try { const content = JSON.parse(mod.content || "{}"); if (mod.kind === "leccion") count = Array.isArray(content.paginas) ? content.paginas.length : 0; else if (mod.kind === "recursos") count = Array.isArray(content.items) ? content.items.length : 0; else if (mod.kind === "vocabulario") count = Array.isArray(content.filas) ? content.filas.length : 0; } catch { fail("El contenido del módulo no tiene un formato válido."); }
      }
      if (pageIndex >= count || count < 1) fail("Esta parte no pertenece al módulo.");
      const pageId = moduleId + ":" + pageIndex;
      const oldPage = await one("progress", q => q.eq("subject_id", p.asigId).eq("student_username", u.username).eq("item_type", "pagina").eq("item_id", pageId));
      if (oldPage) await patch("progress", oldPage.id, { completed: true, updated_at: now() });
      else await insert("progress", { id: uid("g"), subject_id: p.asigId, student_username: u.username, student_name: u.full_name, item_type: "pagina", item_id: pageId, completed: true });
      const pageRows = await rows("progress", q => q.eq("subject_id", p.asigId).eq("student_username", u.username).eq("item_type", "pagina").eq("completed", true));
      const completedCount = new Set(pageRows.filter(x => String(x.item_id).startsWith(moduleId + ":")).map(x => x.item_id)).size;
      const allDone = completedCount >= count;
      const oldModule = await one("progress", q => q.eq("subject_id", p.asigId).eq("student_username", u.username).eq("item_type", "pestaña").eq("item_id", moduleId));
      if (oldModule) await patch("progress", oldModule.id, { completed: allDone, updated_at: now() });
      else if (allDone) await insert("progress", { id: uid("g"), subject_id: p.asigId, student_username: u.username, student_name: u.full_name, item_type: "pestaña", item_id: moduleId, completed: true });
      return { ok: true, partesCompletadas: Math.min(completedCount,count), totalPartes: count, moduloCompletado: allDone };
    }
        case "getMiPromedio": {
      if (u.role !== "estudiante") fail("Acción solo disponible para estudiantes.");
      let subjectIds: string[] = [];
      if (u.program_code === "ib") {
        const memberships = await rows("program_group_students", q => q.eq("student_username", u.username));
        const groupIds = memberships.map(x => x.group_id);
        if (groupIds.length) {
          const links = await rows("program_group_subjects", q => q.in("group_id", groupIds).eq("active", true));
          subjectIds = [...new Set(links.map(x => x.subject_id))];
        }
      } else {
        const enrolls = await rows("enrollments", q => q.eq("student_username", u.username));
        subjectIds = [...new Set(enrolls.map(x => x.subject_id))];
      }
      if (!subjectIds.length) return { promedio: null, evaluaciones: 0, puntos: 0, puntosPosibles: 0 };
      const exams = await rows("exams", q => q.in("subject_id", subjectIds));
      if (!exams.length) return { promedio: null, evaluaciones: 0, puntos: 0, puntosPosibles: 0 };
      const attempts = await rows("exam_attempts", q => q.eq("student_username", u.username).in("exam_id", exams.map(x => x.id)));
      const bestByExam = new Map<string, any>();
      for (const attempt of attempts) {
        if ((attempt.review_status || "graded") !== "graded") continue;
        const score = attempt.reviewed_score !== null ? Number(attempt.reviewed_score) : Number(attempt.score);
        const previous = bestByExam.get(attempt.exam_id);
        if (!previous || score / Math.max(1, Number(attempt.total)) > Number(previous.score) / Math.max(1, Number(previous.total))) {
          bestByExam.set(attempt.exam_id, { score, total: Number(attempt.total) });
        }
      }
      let points = 0, possible = 0;
      for (const grade of bestByExam.values()) { points += grade.score; possible += grade.total; }
      return { promedio: possible > 0 ? Math.round(points / possible * 1000) / 10 : null, evaluaciones: bestByExam.size, puntos: Math.round(points * 100) / 100, puntosPosibles: Math.round(possible * 100) / 100 };
    }
    case "getMyGradebook": {
      if(u.role!=="estudiante") fail("Acción solo disponible para estudiantes.");
      const sid=clean(p.asigId); await enrolled(u,sid);
      const items=await rows("subject_grade_items",q=>q.eq("subject_id",sid).eq("active",true).order("sort_order"));
      const manual=items.filter(x=>x.kind==="manual");
      const scores=manual.length?await rows("subject_grade_scores",q=>q.in("item_id",manual.map(x=>x.id)).eq("student_username",u.username)):[];
      const examItems=items.filter(x=>x.kind==="exam"&&x.exam_id);
      const grouped=items.some(x=>x.kind==="exam_group");
      const allExams=grouped?await rows("exams",q=>q.eq("subject_id",sid)):[];
      const examIds=[...new Set([...examItems.map(x=>x.exam_id),...allExams.map(x=>x.id)])];
      const attempts=examIds.length?await rows("exam_attempts",q=>q.eq("student_username",u.username).in("exam_id",examIds).eq("review_status","graded")):[];
      let earned=0,weight=0,registered=0;
      const evaluations=items.map(it=>{
        let score:any=null;
        if(it.kind==="manual"){const g=scores.find(x=>x.item_id===it.id);if(g)score=Number(g.score);}
        else if(it.kind==="exam_group"){
          const best=new Map<string,number>();
          for(const a of attempts){const total=Number(a.total||0),n=Number(a.reviewed_score!==null?a.reviewed_score:a.score);if(total<=0)continue;const pct=n/total*100;if(!best.has(a.exam_id)||pct>best.get(a.exam_id)!)best.set(a.exam_id,pct);}
          if(best.size)score=[...best.values()].reduce((sum,x)=>sum+x,0)/best.size;
        } else {
          for(const a of attempts.filter(x=>x.exam_id===it.exam_id)){const total=Number(a.total||0),n=Number(a.reviewed_score!==null?a.reviewed_score:a.score);if(total>0&&(score===null||n/total*100>score))score=n/total*100;}
        }
        const points=score===null?0:Math.max(0,Math.min(Number(it.max_score),score))/Number(it.max_score)*Number(it.weight_points||0);
        earned+=points;weight+=Number(it.weight_points||0);if(score!==null)registered++;
        return {id:it.id,titulo:it.title,tipo:it.kind,nota:score===null?null:Math.round(score*100)/100,puntos:Math.round(points*100)/100,peso:Number(it.weight_points||0)};
      });
      return {items:evaluations,promedio:Math.round(earned*100)/100,pesoConfigurado:Math.round(weight*100)/100,evaluacionesRegistradas:registered};
    }
    case "getMisNotas": {
      if (u.role !== "estudiante") fail("Acción solo disponible para estudiantes.");
      await enrolled(u, p.asigId);
      const exs = await rows("exams", q => q.eq("subject_id", p.asigId));
      if (!exs.length) return [];
      return (await rows("exam_attempts", q => q.eq("student_username", u.username).in("exam_id", exs.map(x => x.id)).order("attempted_at", { ascending: false }))).map(x => ({ examenId: x.exam_id, puntaje: x.review_status === "graded" && x.reviewed_score !== null ? x.reviewed_score : x.score, puntajeAutomatico: x.score, total: x.total, estadoRevision: x.review_status || "graded", comentario: x.feedback || "", fecha: x.attempted_at }));
    }
    case "getAnuncios": {
      await enrolled(u, p.asigId);
      return (await rows("announcements", q => q.eq("subject_id", p.asigId).order("pinned", { ascending: false }).order("published_at", { ascending: false }))).map(mapAnnouncement);
    }
    case "saveAnuncio": {
      const a = p.anuncio || {}; await subjectAccess(u, a.asignaturaId);
      if (!clean(a.titulo) || !clean(a.cuerpo)) fail("El anuncio necesita título y texto.");
      if (a.id) await patch("announcements", a.id, { title: a.titulo, body: a.cuerpo, tag: a.tag || "Aviso", pinned: !!a.pin });
      else await insert("announcements", { id: uid("a"), subject_id: a.asignaturaId, title: a.titulo, body: a.cuerpo, tag: a.tag || "Aviso", author: u.full_name, pinned: !!a.pin });
      return { ok: true };
    }
    case "deleteAnuncio": {
      const a = await one("announcements", q => q.eq("id", p.id)); if (!a) fail("Anuncio no encontrado.");
      await subjectAccess(u, a.subject_id); await remove("announcements", p.id); return { ok: true };
    }
    case "getForo": {
      await enrolled(u, p.asigId);
      const a = await subject(p.asigId);
      const { data: foundThreads, error: te } = await db.from("forum_threads").select("*").eq("subject_id", p.asigId).order("updated_at", { ascending: false }).limit(100);
      if (te) throw te;
      let threads = foundThreads || [];
      // Migra el chat antiguo a una conversación histórica, sin perder mensajes.
      if (!threads.length) {
        const legacy = await rows("chat_messages", q => q.eq("subject_id", p.asigId).order("created_at", { ascending: true }));
        if (legacy.length) {
          const first = legacy[0], id = uid("h");
          const h = await insert("forum_threads", { id, subject_id: p.asigId, title: "Historial del foro de dudas", author_username: first.username, author_name: first.display_name, status: "closed" });
          for (const old of legacy) await insert("forum_posts", { id: uid("fp"), thread_id: id, username: old.username, display_name: old.display_name, role: old.role, message: old.message, created_at: old.created_at });
          threads = [h];
        }
      }
      const summaries = [];
      for (const h of (threads || [])) {
        const posts = await rows("forum_posts", q => q.eq("thread_id", h.id).order("created_at", { ascending: false }).limit(1));
        const count = await rows("forum_posts", q => q.eq("thread_id", h.id));
        const last = posts[0];
        summaries.push({ id: h.id, titulo: h.title, estado: h.status, autorUsuario: h.author_username, autor: h.author_name, fecha: h.created_at, actualizado: h.updated_at, respuestas: Math.max(0, count.length - 1), ultimoTexto: last?.message || "", ultimoAutor: last?.display_name || "" });
      }
      let actual = null, mensajes = [];
      if (p.threadId) {
        const h = await one("forum_threads", q => q.eq("id", p.threadId).eq("subject_id", p.asigId));
        if (!h) fail("La conversación no existe o pertenece a otra asignatura.");
        actual = { id: h.id, titulo: h.title, estado: h.status, autorUsuario: h.author_username, autor: h.author_name, fecha: h.created_at };
        mensajes = (await rows("forum_posts", q => q.eq("thread_id", h.id).order("created_at", { ascending: true }))).map(m => ({ id: m.id, usuario: m.username, nombre: m.display_name, rol: m.role, texto: m.message, fecha: m.created_at }));
      }
      return { abierto: !!a.chat_open, conversaciones: summaries, actual, mensajes };
    }
    case "crearConversacion": {
      const a = await subject(p.asigId);
      if (u.role === "estudiante") { await enrolled(u, p.asigId); if (!a.chat_open) fail("El foro está cerrado para nuevas conversaciones."); }
      else await subjectAccess(u, p.asigId);
      const title = clean(p.titulo).slice(0, 120), message = clean(p.texto).slice(0, 4000);
      if (!title || !message) fail("Escribe un título y un mensaje inicial.");
      const id = uid("h");
      const h = await insert("forum_threads", { id, subject_id: p.asigId, title, author_username: u.username, author_name: u.full_name, status: "open" });
      const m = await insert("forum_posts", { id: uid("fp"), thread_id: id, username: u.username, display_name: isDir(u) ? "Dirección" : u.full_name, role: isDir(u) ? "direccion" : u.role, message });
      return { actual: { id: h.id, titulo: h.title, estado: h.status, autorUsuario: h.author_username, autor: h.author_name, fecha: h.created_at }, mensajes: [{ id: m.id, usuario: m.username, nombre: m.display_name, rol: m.role, texto: m.message, fecha: m.created_at }] };
    }
    case "responderConversacion": {
      const h = await one("forum_threads", q => q.eq("id", p.threadId).eq("subject_id", p.asigId));
      if (!h) fail("Conversación no encontrada.");
      const a = await subject(p.asigId);
      if (h.status !== "open") fail("Esta conversación ya fue finalizada.");
      if (u.role === "estudiante") { await enrolled(u, p.asigId); if (!a.chat_open) fail("El foro está cerrado para nuevas respuestas."); }
      else await subjectAccess(u, p.asigId);
      const message = clean(p.texto).slice(0, 4000); if (!message) fail("Escribe una respuesta.");
      const m = await insert("forum_posts", { id: uid("fp"), thread_id: h.id, username: u.username, display_name: isDir(u) ? "Dirección" : u.full_name, role: isDir(u) ? "direccion" : u.role, message });
      await patch("forum_threads", h.id, { updated_at: now() });
      return { mensaje: { id: m.id, usuario: m.username, nombre: m.display_name, rol: m.role, texto: m.message, fecha: m.created_at } };
    }
    case "cerrarConversacion": {
      const h = await one("forum_threads", q => q.eq("id", p.threadId).eq("subject_id", p.asigId));
      if (!h) fail("Conversación no encontrada.");
      await subjectAccess(u, p.asigId);
      await patch("forum_threads", h.id, { status: "closed", closed_at: now(), updated_at: now() });
      return { ok: true };
    }
    case "eliminarConversacion": {
      const h = await one("forum_threads", q => q.eq("id", p.threadId).eq("subject_id", p.asigId));
      if (!h) fail("Conversación no encontrada.");
      if (u.role === "estudiante") {
        await enrolled(u, p.asigId);
        if (h.author_username !== u.username) fail("Solo puedes eliminar conversaciones que hayas iniciado.");
        const replies = await rows("forum_posts", q => q.eq("thread_id", h.id).neq("username", u.username));
        if (replies.length) fail("Esta conversación ya tiene respuestas de otros participantes. Pide al profesor que la elimine.");
      } else await subjectAccess(u, p.asigId);
      await remove("forum_threads", h.id);
      return { ok: true };
    }
    case "eliminarRespuesta": {
      const m = await one("forum_posts", q => q.eq("id", p.postId));
      if (!m) fail("Respuesta no encontrada.");
      const h = await one("forum_threads", q => q.eq("id", m.thread_id).eq("subject_id", p.asigId));
      if (!h) fail("Conversación no encontrada.");
      if (u.role === "estudiante") {
        await enrolled(u, p.asigId);
        if (m.username !== u.username) fail("Solo puedes eliminar tus propias respuestas.");
      } else await subjectAccess(u, p.asigId);
      await remove("forum_posts", m.id);
      await patch("forum_threads", h.id, { updated_at: now() });
      return { ok: true };
    }
    case "getChat": {
      await enrolled(u, p.asigId);
      const a = await subject(p.asigId);
      const { data, error } = await db.from("chat_messages").select("*").eq("subject_id", p.asigId).order("created_at", { ascending: true }).limit(120);
      if (error) throw error;
      return { abierto: !!a.chat_open, mensajes: (data || []).map(m => ({ id: m.id, usuario: m.username, nombre: m.display_name, rol: m.role, texto: m.message, fecha: m.created_at })) };
    }
    case "enviarChat": fail("El foro ahora utiliza conversaciones independientes. Actualiza la página.");
    case "eliminarMensaje": {
      const m = await one("chat_messages", q => q.eq("id", p.id)); if (!m) fail("Mensaje no encontrado.");
      if (u.role === "estudiante") { if (m.username !== u.username) fail("Solo puedes eliminar tus propios mensajes."); }
      else await subjectAccess(u, m.subject_id);
      await remove("chat_messages", p.id); return { ok: true };
    }
    case "setChatAbierto": {
      const a = await subjectAccess(u, p.asigId);
      await patch("subjects", a.id, { chat_open: !!p.abierto });
      return { ok: true, abierto: !!p.abierto };
    }
    case "getResumen": {
      if (isDir(u) && clean(p.programCode || p.auth?.programCode) === "ib") {
        const groups = await rows("program_groups", q => q.eq("program_code", "ib").order("name"));
        const allMemberships = groups.length ? await rows("program_group_students", q => q.in("group_id", groups.map(x => x.id))) : [];
        const links = await rows("program_subjects", q => q.eq("program_code", "ib").eq("active", true));
        return {
          grupos: groups.map(g => ({ grupo: g.name, id: g.id, ubicacion: g.location, total: allMemberships.filter(m => m.group_id === g.id).length, activos: allMemberships.filter(m => m.group_id === g.id).length, inactivos: 0 })),
          asignaturas: links.map(l => l.subject_id),
          totales: { estudiantes: new Set(allMemberships.map(m => m.student_username)).size, activos: new Set(allMemberships.map(m => m.student_username)).size, inactivos: 0, asignaturas: links.length, profesores: (await rows("app_users", q => q.eq("role", "profesor"))).length }
        };
      }
      requireDir(u);
      const [students, subjectLinks, enrolls] = await Promise.all([
        rows("app_users", q => q.eq("role", "estudiante").eq("program_code", "pastoral")),
        rows("program_subjects", q => q.eq("program_code", "pastoral").eq("active", true)),
        rows("enrollments")
      ]);
      const subjects = subjectLinks.length ? await rows("subjects", q => q.in("id", subjectLinks.map(x => x.subject_id))) : [];
      const groupMap = new Map();
      for (const e of students) {
        const g = e.group_name || "Sin grupo";
        if (!groupMap.has(g)) groupMap.set(g, { grupo: g, total: 0, activos: 0, inactivos: 0 });
        const v = groupMap.get(g); v.total++; if (e.status === "Activo") v.activos++; else v.inactivos++;
      }
      const subjectRows = [];
      for (const a of subjects) {
        const ms = enrolls.filter(m => m.subject_id === a.id);
        const pcs = await Promise.all(ms.map(m => progressSummary(a.id, m.student_username)));
        subjectRows.push({ ...mapSubject(a), estudiantes: ms.length, progresoMedio: pcs.length ? Math.round(pcs.reduce((s, x) => s + x.pct, 0) / pcs.length) : 0 });
      }
      return { grupos: Array.from(groupMap.values()), asignaturas: subjectRows, totales: { estudiantes: students.length, activos: students.filter(x => x.status === "Activo").length, inactivos: students.filter(x => x.status !== "Activo").length, asignaturas: subjects.length, profesores: (await rows("app_users", q => q.eq("role", "profesor"))).length } };
    }
    default: fail("Acción desconocida: " + action);
  }
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const action = clean(body.action);
    const payload = body.payload || {};
    let user = null;
    if (!["login", "loginProfesor", "loginStaff", "ping"].includes(action)) user = await authenticate(req);
    const data = await handle(action, payload, user);
    return new Response(JSON.stringify({ ok: true, data }), { status: 200, headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: e?.message || "Error interno." }), { status: 400, headers: cors });
  }
});
