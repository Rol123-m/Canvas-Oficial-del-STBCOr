/* ============================================================
   APP.JS · Plataforma de Asignaturas del Seminario
   Modelo basado en la página de griego (mismo diseño y patrones).
   Roles: estudiante · profesor · rector · decano · secretaria
   ============================================================ */
(() => {
'use strict';
const C = window.CONFIG, API = window.API;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const fmtD = iso => { try { return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
const fmtDT = iso => { try { const d = new Date(iso); return d.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
function tiempoEnCampo(value) {
 if(!value)return 'Sin fecha de llegada';
 const start=new Date(String(value).slice(0,7)+'-01T00:00:00');if(Number.isNaN(start.getTime()))return 'Fecha no válida';
 const now=new Date();let months=(now.getFullYear()-start.getFullYear())*12+now.getMonth()-start.getMonth();months=Math.max(0,months);
 const years=Math.floor(months/12),rest=months%12;
 return [years?years+' año'+(years===1?'':'s'):'',rest?rest+' mes'+(rest===1?'':'es'):''].filter(Boolean).join(' y ')||'Menos de un mes';
}
const inicial = n => (n || '?').trim().charAt(0).toUpperCase();

/* ---------- utilidades UI ---------- */
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = `<span>${esc(msg)}</span>`;
  $('#toasts').append(t); setTimeout(() => t.remove(), 3800);
}
function dialog(title, body) {
  const d = $('#dlg'); d.innerHTML = `<div class="dh"><h3>${title}</h3><button aria-label="Cerrar" id="dx">&times;</button></div><div class="db">${body}</div>`;
  $('#dx').onclick = () => d.close(); if (!d.open) d.showModal(); return d;
}
const ring = (p, cls = '') => `<div class="ring ${cls}" style="--p:${p}"><b>${p}%</b></div>`;
function download(name, text, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const csv = rows => '\ufeff' + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
const chk = (cond, html) => cond ? html : '';

/* ---------- estado ---------- */
const KEYS = 'seminario.sesion.v1', KEYSEEN = 'seminario.seen.v1';
let S = {
  sesion: null,
  asigs: [], asigId: null, programas: [], programaActivo: 'pastoral', gruposIB: [], ibGroup: null, catalogoIB: [], ibProgressGroups: [], progresoGroupId: '', ibStudentsGroups: [], studentsGroupId: '', evalGroupName: '',
  pestanas: [], examenes: [], matriculados: [], anuncios: [], progreso: [],
  estudiantes: [], profesores: [], cuentasPersonal: [], grupos: [], resumen: null,
  misNotas: [], promedioGeneral: null, gradebook: null, studentGradebook: null, transcript: null, resIntentos: [], editQs: [], editExam: null, resExamen: null, reviewAttempt: null, ultimo: null,
  anunciosTodas: [], chat: { abierto: false, mensajes: [] }, chatTimer: null
};
const rol = () => S.sesion?.rol;
const esEst = () => rol() === 'estudiante';
const esProf = () => rol() === 'profesor';
const esIBDirector = () => rol() === 'ib_director' && !S.sesion?.isIBGeneralDirector;
const esIBGeneralDirector = () => !!S.sesion?.isIBGeneralDirector;
const esDir = () => ['rector', 'decano', 'secretaria', 'ib_director'].includes(rol()) || esIBGeneralDirector() || !!S.sesion?.isTecnologia;
const esTecnologia = () => !!S.sesion?.isTecnologia;
const esStaff = () => esProf() || esDir();
const labelRol = r => ({ estudiante: 'Estudiante', profesor: 'Profesor', rector: 'Rectoría', decano: 'Decanato', secretaria: 'Secretaría', ib_director: S.sesion?.isIBGeneralDirector ? 'Dirección General de Institutos Bíblicos' : 'Dirección de Institutos Bíblicos' }[r] || r);
const asig = () => S.asigs.find(a => a.id === S.asigId);
function sesionPublica() { const { rol: r, nombre, usuario, grupo, programCode } = S.sesion; return { rol: r, nombre, usuario, grupo, programCode }; }
const seen = () => { try { return JSON.parse(localStorage.getItem(KEYSEEN)) || []; } catch { return []; } };
const unseen = () => S.anuncios.filter(a => !seen().includes(a.id)).length;
const TIPOS = { contenido: ['Lectura', 'fa-book'], leccion: ['Lección', 'fa-graduation-cap'], vocabulario: ['Vocabulario', 'fa-book-open'], recursos: ['Recursos', 'fa-folder-open'], enlace: ['Enlace', 'fa-link'] };
const notaTxt = n => n ? `${n.puntaje}/${n.total} (${n.total ? Math.round(n.puntaje / n.total * 100) : 0}%)` : null;

const moduleIsDone = (username, module) => {
  let content = {}; try { content = JSON.parse(module.contenido || '{}'); } catch {}
  const total = module.tipo === 'leccion' ? (content.paginas || []).length : module.tipo === 'recursos' ? (content.items || []).length : module.tipo === 'vocabulario' ? (content.filas || []).length : 1;
  if (!total) return false;
  const prefix = module.id + ':';
  const completed = new Set(S.progreso.filter(x => x.usuario === username && x.tipo === 'pagina' && x.completado && String(x.itemId).startsWith(prefix)).map(x => x.itemId));
  return Array.from({length:total},(_,i)=>completed.has(prefix+i)).every(Boolean);
};

/* progreso (espejo de la lógica del servidor) */
function progresoDe(usuario) {
  const p = S.pestanas.filter(x => x.visible !== false), x = S.examenes.filter(x => x.visible !== false);
  const pg = S.progreso.filter(y => y.usuario === usuario);
  const dP = new Set(p.filter(module => moduleIsDone(usuario,module)).map(module => module.id));
  const dX = new Set(pg.filter(y => y.tipo === 'examen' && y.completado).map(y => y.itemId));
  const tot = p.length + x.length;
  const done = p.filter(y => dP.has(y.id)).length + x.filter(y => dX.has(y.id)).length;
  return { done, tot, pct: tot ? Math.round(done / tot * 100) : 0 };
}
const progresoMedio = () => {
  const l = S.matriculados.map(m => progresoDe(m.usuario).pct);
  return l.length ? Math.round(l.reduce((a, x) => a + x, 0) / l.length) : 0;
};

/* ---------- carga de datos ---------- */
async function loadAsigs() {
  S.asigs = await API.call('getAsignaturas', { sesion: sesionPublica(), programCode: S.programaActivo });
  if (!S.asigs.some(a => a.id === S.asigId)) S.asigId = S.asigs[0]?.id || null;
}
async function loadAsigData() {
  if (!S.asigId) { S.pestanas = S.examenes = S.matriculados = S.anuncios = S.progreso = []; return; }
  const st = esStaff();
  const currentView = location.hash.slice(2).split('/')[0];
  const isProgressIB = S.programaActivo === 'ib' && currentView === 'progreso';
  const isStudentsIB = S.programaActivo === 'ib' && currentView === 'estudiantes';
  const groupId = isProgressIB ? S.progresoGroupId : isStudentsIB ? S.studentsGroupId : '';
  const [p, x, m, a, g] = await Promise.all([
    API.call('getPestanas', { asigId: S.asigId, todas: st }),
    API.call('getExamenes', { asigId: S.asigId, todas: st }),
    st ? API.call('getMatriculados', { asigId: S.asigId, auth: authCod(), programCode: S.programaActivo, groupId }) : Promise.resolve(S.matriculados || []),
    API.call('getAnuncios', { asigId: S.asigId }),
    esEst() ? API.call('getProgreso', { asigId: S.asigId, usuario: S.sesion.usuario }) : API.call('getProgreso', { asigId: S.asigId, auth: authCod(), programCode: S.programaActivo, groupId })
  ]);
  S.pestanas = Array.isArray(p) ? p : []; S.examenes = Array.isArray(x) ? x : []; S.matriculados = Array.isArray(m) ? m : []; S.anuncios = Array.isArray(a) ? a : []; S.progreso = Array.isArray(g) ? g : [];
}
const authCod = () => esDir()
  ? { rol: 'dir', programCode: S.programaActivo }
  : { rol: 'prof', usuario: S.sesion.usuario, programCode: S.programaActivo };
const sesionForo = () => sesionPublica();

/* ---------- login ---------- */
let loginModo = 'est';
let approvalsPoll = null;
let examTimer = null;
function loginView() {
  const demo = API.demo;
  const campos = loginModo === 'dir'
    ? `<div class="fld"><label for="c">Clave de dirección</label><div class="in"><input id="c" type="password" required autocapitalize="none" placeholder="Introduce tu código de acceso"></div></div>`
    : `<div class="fld"><label for="u">Usuario</label><div class="in"><input id="u" name="username" required autocapitalize="none" autocomplete="username"></div></div>
       <div class="fld"><label for="p">Contraseña</label><div class="in"><input id="p" name="password" type="password" required autocomplete="current-password"><button type="button" id="eye" aria-label="Mostrar contraseña"><i class="fas fa-eye"></i></button></div></div>`;
  return `<div class="login"><section class="hero"><img src="${C.logo}" alt="Logo del Seminario"><span class="pill">CURSO ${esc(C.course)}</span>
  <h1>${esc(C.app)}</h1><p class="sub">${esc(C.school)}. Asignaturas con módulos, evaluaciones, progreso, anuncios y foro de dudas, siguiendo el modelo de la página de griego.</p>
  <div class="feats"><div><i class="fas fa-layer-group"></i>Módulos y pestañas que el profesor crea y ordena</div>
  <div><i class="fas fa-clipboard-check"></i>Quizzes de selección múltiple corregidos al instante</div>
  <div><i class="fas fa-comments"></i>Foro de dudas en vivo que el profesor abre y cierra</div>
  <div><i class="fas fa-chart-line"></i>Progreso registrado por estudiante y por grupo</div>
  <div><i class="fas fa-users-gear"></i>La dirección crea asignaturas, asigna profesores y envía credenciales</div></div></section>
  <section class="formside"><div class="form"><h2>Iniciar sesión</h2><p class="s">Entra con tu cuenta del seminario.</p>
  <div class="tabs" style="margin-bottom:1.1rem"><button type="button" data-m="est" class="${loginModo === 'est' ? 'on' : ''}">Estudiante</button><button type="button" data-m="prof" class="${loginModo === 'prof' ? 'on' : ''}">Profesor</button><button type="button" data-m="dir" class="${loginModo === 'dir' ? 'on' : ''}">Dirección</button></div>
  <form id="lf" autocomplete="on">${campos}
    <div class="err" id="er" role="alert"></div>
    <button class="btn" type="submit">Entrar <i class="fas fa-arrow-right"></i></button></form>
  ${demo ? `<div class="hint"><b>Modo demo</b> (sin servidor). Prueba con: estudiante <code>jose.aguilera</code> / <code>rk7bmsqr</code> · profesor <code>eliud.griego</code> / <code>griego2026</code> · dirección <code>rector-kmczyts</code>.<br>
  Conecta Google Sheets en <code>js/config.js</code> (campo <code>api</code>). <button class="btn sec sm" id="rstd" style="margin-top:.5rem"><i class="fas fa-rotate-left"></i> Restablecer datos de prueba</button></div>` : ''}
  <p class="foot-note">¿Olvidaste tu contraseña? Consúltala con tu profesor o con la secretaría.<br>© ${esc(C.course)} · ${esc(C.school)}</p></div></section></div>`;
}
function bindLogin() {
  $$('.tabs [data-m]').forEach(b => b.onclick = () => { loginModo = b.dataset.m; boot(); });
  $('#eye') && ($('#eye').onclick = () => { const p = $('#p'); p.type = p.type === 'password' ? 'text' : 'password'; });
  $('#rstd') && ($('#rstd').onclick = () => { window.DemoAPI.reset(); localStorage.removeItem(KEYS); toast('Datos de prueba restablecidos.'); boot(); });
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const er = $('#er'); er.textContent = ''; $('#lf .btn').disabled = true;
    try {
      if (loginModo === 'est') {
        const d = await API.call('login', { u: $('#u').value.trim(), p: $('#p').value });
        S.sesion = { rol: 'estudiante', nombre: d.nombre, grupo: d.grupo, usuario: d.usuario, programCode: d.programCode || 'pastoral' };
      } else if (loginModo === 'prof') {
        const d = await API.call('loginProfesor', { u: $('#u').value.trim(), p: $('#p').value });
        S.sesion = { rol: d.rol || 'profesor', nombre: d.nombre, usuario: d.usuario, isTecnologia: !!d.isTecnologia, programCode: d.programCode || 'pastoral' };
      } else {
        const d = await API.call('loginStaff', { codigo: $('#c').value.trim() });
        S.sesion = { rol: d.rol, nombre: d.nombre, usuario: d.usuario || null, isTecnologia: !!d.isTecnologia, isIBGeneralDirector: !!d.isIBGeneralDirector, programCode: d.programCode || 'pastoral' };
      }
      S.programas = await API.call('getPrograms');
      S.programaActivo = esEst() ? (S.sesion.programCode || 'pastoral') : (esIBDirector() ? 'ib' : (S.programas.some(p => p.code === S.sesion.programCode) ? S.sesion.programCode : (S.programas[0]?.code || 'pastoral')));
      S.sesion.programCode = S.programaActivo;
      localStorage.setItem(KEYS, JSON.stringify(S.sesion));
      S.asigId = null; await loadAsigs();
      location.hash = esIBDirector() ? '#/ib' : (esDir() ? '#/direccion' : (esProf() ? '#/asignaturas' : '#/mis'));
      route();
    } catch (ex) { er.textContent = ex.message; $('#lf .btn').disabled = false; }
  };
}
async function boot() {
  document.documentElement.style.setProperty('--navy', C.tema.navy);
  document.documentElement.style.setProperty('--navy-d', C.tema.navyD);
  document.documentElement.style.setProperty('--navy-l', C.tema.navyL);
  document.documentElement.style.setProperty('--gold', C.tema.gold);
  document.documentElement.style.setProperty('--green', C.tema.green);
  document.documentElement.style.setProperty('--flame', C.tema.flame);
  document.documentElement.style.setProperty('--bg', C.tema.bg);
  if (!S.sesion) { try { S.sesion = JSON.parse(localStorage.getItem(KEYS)); } catch { S.sesion = null; } }
  if (S.sesion && !API.hasSession) { S.sesion = null; localStorage.removeItem(KEYS); }
  if (!S.sesion) { $('#app').innerHTML = loginView(); bindLogin(); return; }
  try {
    S.programas = await API.call('getPrograms');
    S.programaActivo = esEst() ? (S.sesion.programCode || 'pastoral') : (S.programas.some(p => p.code === S.sesion.programCode) ? S.sesion.programCode : (esIBDirector() ? 'ib' : (S.programas.some(p => p.code === S.programaActivo) ? S.programaActivo : (S.programas[0]?.code || 'pastoral'))));
    S.sesion.programCode = S.programaActivo;
    localStorage.setItem(KEYS, JSON.stringify(S.sesion));
    await loadAsigs();
  } catch (ex) {
    if (/sesión ha caducado|inicia sesión/i.test(ex.message)) {
      S.sesion = null; localStorage.removeItem(KEYS); API.logout();
      $('#app').innerHTML = loginView(); bindLogin(); return;
    }
    $('#app').innerHTML = `<div class="notice"><i class="fas fa-triangle-exclamation"></i> ${esc(ex.message)}</div>`; return;
  }
  shell();
  if (esTecnologia() && !approvalsPoll) {
    approvalsPoll = setInterval(async () => {
      try {
        S.deletionRequests = await API.call('getDeletionRequests', { auth: authCod() });
        const count = S.deletionRequests.filter(x => x.status === 'pending').length;
        document.querySelectorAll('[data-r="aprobaciones"]').forEach(link => {
          let badge = link.querySelector('[data-approval-badge]');
          if (count && !badge) { badge = document.createElement('em'); badge.className = 'bdg'; badge.dataset.approvalBadge = '1'; link.append(badge); }
          if (badge) { badge.textContent = count ? String(count) : ''; badge.hidden = !count; }
        });
        if (location.hash === '#/aprobaciones') route();
      } catch (_) {}
    }, 30000);
  }
  route();
}

/* ---------- shell ---------- */
const STAFF_NAV = [['resumen', 'fa-gauge-high', 'Resumen'], ['evaluaciones', 'fa-calculator', 'Evaluaciones'], ['modulos', 'fa-layer-group', 'Módulos'], ['estudiantes', 'fa-user-graduate', 'Estudiantes'], ['examenes', 'fa-clipboard-check', 'Exámenes'], ['anuncios', 'fa-bullhorn', 'Anuncios'], ['foro', 'fa-comments', 'Foro'], ['progreso', 'fa-chart-line', 'Progreso'], ['ajustes', 'fa-gear', 'Ajustes']];
function navItems() {
  if (esEst()) return [['mis', 'fa-graduation-cap', 'Mis asignaturas'], ['modulos', 'fa-layer-group', 'Módulos'], ['examenes', 'fa-clipboard-check', 'Exámenes'], ['anuncios', 'fa-bullhorn', 'Anuncios'], ['foro', 'fa-comments', 'Foro'], ['progreso', 'fa-chart-line', 'Mi progreso']];
  if (esDir() && S.programaActivo === 'ib') return [['ib', 'fa-building-columns', 'Institutos Bíblicos'], ['asignaturas', 'fa-graduation-cap', 'Asignaturas IB'], ...STAFF_NAV];
  return esDir() ? [['direccion', 'fa-sitemap', 'Dirección'], ...(esTecnologia() ? [['cuentas', 'fa-user-shield', 'Gestión de cuentas'], ['aprobaciones', 'fa-shield-halved', 'Autorizaciones']] : []), ['base', 'fa-users', 'Estudiantes (base)'], ...STAFF_NAV] : [['asignaturas', 'fa-graduation-cap', 'Mis asignaturas'], ...STAFF_NAV];
}
const navLink = n => `<a href="#/${n[0]}" data-r="${n[0]}"><i class="fas ${n[1]}"></i><span>${n[2]}</span>${n[0] === 'anuncios' && unseen() > 0 ? `<em class="bdg">${unseen()}</em>` : n[0] === 'aprobaciones' && (S.deletionRequests || []).filter(x => x.status === 'pending').length > 0 ? `<em class="bdg" data-approval-badge="1">${(S.deletionRequests || []).filter(x => x.status === 'pending').length}</em>` : ''}</a>`;
function shell() {
  const s = S.sesion;
  const sel = S.asigs.length ? `<select class="sel" id="asel" title="Cambiar asignatura">${S.asigs.map(a => `<option value="${a.id}"${a.id === S.asigId ? ' selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select>` : '';
  const staffSide = esStaff();
  const progSel = staffSide && S.programas.length > 1 ? `<select class="sel" id="programsel" title="Cambiar programa académico">${S.programas.map(p => `<option value="${esc(p.code)}"${p.code === S.programaActivo ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select>` : '';
  const modulos = S.pestanas.filter(p => p.visible !== false);
  $('#app').innerHTML = `<header class="top"><a class="brand" href="#/${staffSide ? 'resumen' : 'mis'}"><img src="${C.logo}" alt=""><span><b>${esc(C.app)}</b><small>${esc(C.school)}</small></span></a><span class="sp"></span>${sel}${progSel}
    <div class="who"><span>${esc(s.nombre)}<small>${labelRol(s.rol)}${esEst() ? ' · ' + esc(s.grupo || '') : ''}</small></span><div class="av">${esc(inicial(s.nombre))}</div></div>
    <button class="icn" id="out" title="Salir" aria-label="Cerrar sesión"><i class="fas fa-right-from-bracket"></i></button></header>
  <div class="layout"><aside class="side">${staffSide ? `${(esDir() && S.programaActivo === 'ib') ? navLink(['ib','fa-building-columns','Institutos Bíblicos']) : ''}<a href="#/asignaturas" data-r="asignaturas"><i class="fas fa-graduation-cap"></i>${esDir() ? (S.programaActivo === 'ib' ? 'Asignaturas IB' : 'Todas las asignaturas') : 'Mis asignaturas'}</a>${esDir() ? `<h5>Administración</h5>${S.programaActivo === 'ib' ? '' : navLink(['direccion','fa-sitemap','Panel de control'])}${esTecnologia() ? navLink(['cuentas','fa-user-shield','Gestión de cuentas']) + navLink(['aprobaciones','fa-shield-halved','Autorizaciones']) : ''}${navLink(['base','fa-users','Base de estudiantes / Expedientes'])}${navLink(['certificacion','fa-file-certificate','Certificación de notas'])}` : navLink(['certificacion','fa-file-certificate','Certificación de notas'])}<h5>Asignatura</h5>${S.asigId ? STAFF_NAV.map(navLink).join('') : '<div class="mini">Selecciona o crea una asignatura para gestionarla.</div>'}<span class="grow"></span>` : `${navItems().map(navLink).join('')}<h5>Módulos</h5>${modulos.map(m => `<a href="#/modulo/${m.id}" data-r="modulo/${m.id}"><i class="fas ${esc(m.icono || 'fa-book')}"></i><span>${esc(m.titulo)}</span></a>`).join('')}<span class="grow"></span>`}
  <div class="mini">© ${esc(C.course)} · ${esc(C.school)}</div></aside><main id="view"></main></div>
  <nav class="bnav">${bnavLinks()}</nav>`;
  $('#out').onclick = () => { API.logout(); if (approvalsPoll) { clearInterval(approvalsPoll); approvalsPoll = null; } localStorage.removeItem(KEYS); S.sesion = null; S.asigId = null; location.hash = ''; boot(); };
  $('#asel') && ($('#asel').onchange = async e => { S.asigId = e.target.value; await route(); });
  $('#programsel') && ($('#programsel').onchange = async e => { S.programaActivo = e.target.value; S.sesion.programCode = S.programaActivo; localStorage.setItem(KEYS, JSON.stringify(S.sesion)); S.asigId = null; await loadAsigs(); shell(); nav(S.programaActivo === 'ib' && esDir() ? 'ib' : (esDir() ? 'direccion' : 'asignaturas')); });
}
function bnavLinks() {
  const L = esEst()
    ? [['mis', 'fa-graduation-cap', 'Asignaturas'], ['modulos', 'fa-layer-group', 'Módulos'], ['examenes', 'fa-clipboard-check', 'Exámenes'], ['progreso', 'fa-chart-line', 'Progreso']]
    : [['resumen', 'fa-gauge-high', 'Resumen'], ['evaluaciones', 'fa-calculator', 'Evaluaciones'], ['examenes', 'fa-clipboard-check', 'Exámenes'], ['modulos', 'fa-layer-group', 'Módulos'], ['estudiantes', 'fa-user-graduate', 'Alumnos']];
  return L.map(navLink).join('') + `<a href="#/mas" data-act="mas"><i class="fas fa-ellipsis"></i>Más</a>`;
}

/* ---------- router ---------- */
const ROUTES = ['mis', 'panel', 'inicio', 'modulos', 'modulo', 'examenes', 'examen', 'examen-editar', 'resultados', 'revision', 'anuncios', 'foro', 'progreso', 'asignaturas', 'resumen', 'estudiantes', 'ajustes', 'direccion', 'base', 'aprobaciones', 'cuentas', 'ib', 'ib-grupo', 'evaluaciones', 'certificacion'];
async function route() {
  if (examTimer) { clearInterval(examTimer); examTimer = null; }
  if (!S.sesion) return boot();
  detenerForo();
  const [r0, a] = (location.hash.slice(2) || (esDir() ? (S.programaActivo === 'ib' ? 'ib' : 'resumen') : (esStaff() ? 'resumen' : 'mis'))).split('/');
  let r = r0;
  if (esIBDirector() && S.programaActivo === 'ib' && (r === 'resumen' || r === 'direccion') && !S.asigId) r = 'ib';
  if (esDir() && S.programaActivo === 'ib' && r === 'direccion') r = 'ib';
  if (esEst() && r === 'asignaturas') r = 'mis';
  if (esStaff() && r === 'mis') r = 'asignaturas';
  if (!ROUTES.includes(r) || r === 'mas') return nav(esStaff() ? 'resumen' : 'mis');
  const soloStaff = ['resumen', 'evaluaciones', 'certificacion', 'estudiantes', 'examen-editar', 'resultados', 'revision', 'ajustes', 'asignaturas'];
  if (soloStaff.includes(r) && !esStaff()) return nav('mis');
  const soloDireccion = ['direccion', 'base', 'aprobaciones', 'cuentas'];
  if (soloDireccion.includes(r) && !esDir()) return nav(esStaff() ? 'resumen' : 'mis');
  if (r === 'cuentas' && !esTecnologia()) return nav('direccion');
  if (r === 'examen' && esStaff()) r = 'resultados';
  // Evaluaciones necesita una asignatura activa. Si el estado se perdió al cambiar
  // de programa o al restaurar la sesión, volver a cargar el catálogo antes de redirigir.
  if (r === 'evaluaciones' && esStaff() && !S.asigId) {
    try {
      if (!Array.isArray(S.asigs) || !S.asigs.length) await loadAsigs();
      if (!S.asigId && S.asigs?.length) S.asigId = S.asigs[0].id;
    } catch (asigError) {
      S.gradebookError = 'No se pudieron cargar las asignaturas: ' + (asigError.message || 'error de conexión');
    }
  }
  if (esEst() && !S.asigId && ['panel', 'modulos', 'modulo', 'examenes', 'examen', 'anuncios', 'foro', 'progreso'].includes(r)) {
    shell();
    $('#view').innerHTML = '<div class="empty"><i class="fas fa-inbox"></i>Aún no estás matriculado en ninguna asignatura. Pide a la dirección que te añada.</div>';
    return;
  }
  try {
    if (esStaff() && !S.asigId && !['asignaturas', 'base', 'direccion', 'aprobaciones', 'ib', 'ib-grupo', 'certificacion', 'evaluaciones'].includes(r)) return nav(esDir() ? (S.programaActivo === 'ib' ? 'ib' : 'direccion') : 'asignaturas');
    if (esTecnologia() && r !== 'evaluaciones') S.deletionRequests = await API.call('getDeletionRequests', { auth: authCod() });
    if (r === 'progreso' && esStaff() && S.programaActivo === 'ib') {
      S.ibProgressGroups = await API.call('getIBProgressGroups', { auth: authCod(), asigId: S.asigId });
      if (esIBDirector() && S.ibProgressGroups.length === 1) S.progresoGroupId = S.ibProgressGroups[0].id;
      else if (S.progresoGroupId && !S.ibProgressGroups.some(g => g.id === S.progresoGroupId)) S.progresoGroupId = '';
    }
    if ((r === 'estudiantes' || r === 'evaluaciones') && esStaff() && S.programaActivo === 'ib') {
      try { S.ibStudentsGroups = (await API.call('getIBProgressGroups', { auth: authCod(), asigId: S.asigId })) || []; }
      catch (groupError) { S.ibStudentsGroups = []; if (r !== 'evaluaciones') throw groupError; }
      if (!S.studentsGroupId || !S.ibStudentsGroups.some(g => g.id === S.studentsGroupId)) S.studentsGroupId = S.ibStudentsGroups[0]?.id || '';
    }
    if (r === 'evaluaciones') {
      S.pestanas = []; S.anuncios = []; S.progreso = [];
      try { S.examenes = await API.call('getExamenes', { asigId: S.asigId, todas: true }); } catch (_) { S.examenes = []; }
      try {
        S.matriculados = S.programaActivo === 'ib' ? [] : (await API.call('getMatriculados', { asigId:S.asigId, auth:authCod(), programCode:S.programaActivo })) || [];
        const available = [...new Set(S.matriculados.map(x=>String(x.grupo||'').trim()).filter(Boolean))];
        if (S.evalGroupName && !available.includes(S.evalGroupName)) S.evalGroupName = '';
        if (!S.evalGroupName && available.length === 1) S.evalGroupName = available[0];
      } catch (_) { S.matriculados = []; }
    } else if (['panel', 'modulos', 'modulo', 'examenes', 'examen', 'examen-editar', 'resultados', 'anuncios', 'foro', 'progreso', 'resumen', 'estudiantes', 'ajustes'].includes(r)) await loadAsigData();
    if (r === 'mis') { S.anunciosTodas = await Promise.all(S.asigs.map(async asg => ({ asig, anuncios: await API.call('getAnuncios', { asigId: asg.id }) }))); if (esEst()) S.promedioGeneral = await API.call('getMiPromedio'); }
    if (r === 'panel' && esEst()) S.promedioGeneral = await API.call('getMiPromedio');
    if (r === 'foro') S.chat = await API.call('getForo', { asigId: S.asigId, threadId: a || '' });
    if (esEst() && ['panel', 'examenes', 'progreso', 'modulos', 'examen'].includes(r)) S.misNotas = await API.call('getMisNotas', { usuario: S.sesion.usuario, clave: S.sesion.clave, asigId: S.asigId });
    if (esEst() && ['panel','progreso'].includes(r)) S.studentGradebook = await API.call('getMyGradebook', { asigId:S.asigId });
    if (r === 'evaluaciones') { S.gradebookError = ''; try { const book = await API.call('getGradebook', { asigId: S.asigId, programCode: S.programaActivo, groupId: S.programaActivo === 'ib' ? (S.studentsGroupId || '') : (S.evalGroupName || '') }); S.gradebook = { ...(book || {}), items: Array.isArray(book?.items) ? book.items : [], students: Array.isArray(book?.students) ? book.students : [] }; } catch (gradeError) { S.gradebook = { items: [], students: [], promedioGrupo: 0, pesoConfigurado: 0 }; S.gradebookError = gradeError.message || 'No se pudo cargar el libro de calificaciones.'; } }
    if (r === 'resultados') S.resIntentos = (await API.call('getIntentos', { auth: authCod(), examenId: a })) || [];
    if (r === 'revision') S.reviewAttempt = await API.call('getIntentoDetalle', { auth: authCod(), intentoId: a });
    if (r === 'progreso' && esStaff()) S.intentosAsig = await API.call('getIntentosAsig', { auth: authCod(), asigId: S.asigId, programCode: S.programaActivo, groupId: S.programaActivo === 'ib' ? S.progresoGroupId : '' });
    if (r === 'examen') { S.resExamen = null; S.examenActual = await API.call('getExamen', { id: a }); }
    if (r === 'examen-editar' && a !== 'nuevo') { const ex = await API.call('getExamen', { id: a }); S.editExam = ex; S.editQs = ex.preguntas.map(q => ({ ...q, tipo: ['sm','vf','red'].includes(q.tipo) ? q.tipo : 'red', metadata: q.tipo === 'red' ? (q.metadata || {}) : {} })); }
    if (r === 'examen-editar' && a === 'nuevo') { S.editExam = { titulo: '', descripcion: '', visible: true }; S.editQs = []; }
    if (r === 'direccion') { S.resumen = await API.call('getResumen', { auth: authCod(), programCode: S.programaActivo }); S.profesores = await API.call('getProfesores', { auth: authCod() }); }
    if (r === 'base') { S.estudiantes = await API.call('getEstudiantes', { auth: authCod(), programCode: S.programaActivo }); if (S.programaActivo === 'ib') S.gruposIB = await API.call('getIBGroups', { auth: authCod() }); }
    if (r === 'ib') S.gruposIB = await API.call('getIBGroups', { auth: authCod() });
    if (r === 'ib-grupo') { S.ibGroup = await API.call('getIBGroupDetails', { auth: authCod(), groupId: a }); S.catalogoIB = await API.call('getIBSubjectCatalog', { auth: authCod() }); S.profesores = await API.call('getProfesores', { auth: authCod() }); }
    if (r === 'certificacion') { S.estudiantes = esDir() ? await API.call('getEstudiantes',{programCode:S.programaActivo}) : (S.asigId ? await API.call('getMatriculados',{asigId:S.asigId,auth:authCod(),programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):''}) : []); }
    if (r === 'cuentas') S.cuentasPersonal = await API.call('getStaffAccounts');
    if (r === 'anuncios') localStorage.setItem(KEYSEEN, JSON.stringify(S.anuncios.map(x => x.id)));
    shell();
    const act = r === 'modulo' ? 'modulos' : r === 'panel' ? 'mis' : ['examen', 'examen-editar', 'resultados', 'revision'].includes(r) ? 'examenes' : r;
    $$('.side a,.bnav a').forEach(x => x.classList.toggle('on', (x.dataset.r || '') === r || (x.dataset.r || '') === act));
    $('#view').innerHTML = VIEW[r] ? VIEW[r](a) : VIEW[esStaff() ? 'resumen' : 'inicio']();
    BIND[r] && BIND[r](a);
    if (r === 'progreso' && S.programaActivo === 'ib') { const sel = $('#ibprogressgroup'); if (sel) sel.onchange = async () => { S.progresoGroupId = sel.value; await route(); }; }
    if ((r === 'estudiantes' || r === 'evaluaciones') && S.programaActivo === 'ib') { const sel = $('#ibstudentsgroup'); if (sel) sel.onchange = async () => { S.studentsGroupId = sel.value; await route(); }; }
    if (r === 'modulo') cargarRecursosHtml();
    window.scrollTo(0, 0);
  } catch (ex) { const v = $('#view'); if (v) v.innerHTML = `<div class="notice"><i class="fas fa-triangle-exclamation"></i> ${esc(ex.message)}</div>`; }
}
function nav(r) { location.hash = '#/' + r; }
const openedStudyParts = new Map();
function findStudyButton(moduleId, index) {
  return $$('[data-page-complete]').find(button => button.dataset.moduleId === String(moduleId) && button.dataset.pageComplete === String(index));
}
function rememberOpenedPart(moduleId, index, title) {
  const button = findStudyButton(moduleId, index);
  const status = button?.closest('.study-page-action')?.querySelector('.tag');
  if (status?.classList.contains('done')) return;
  if (!openedStudyParts.has(moduleId)) openedStudyParts.set(moduleId, new Map());
  openedStudyParts.get(moduleId).set(String(index), title || ('Parte ' + (Number(index) + 1)));
  if (button) { button.disabled = false; button.innerHTML = '<i class="fas fa-check-circle"></i> Marcar como completado'; if (status) { status.textContent = 'Material abierto · pendiente de confirmar'; status.className = 'tag prog'; } }
}
function handleStudyExit(event) {
  const oldHash = new URL(event.oldURL).hash;
  const nextHash = new URL(event.newURL).hash;
  const match = /^#\/modulo\/([^/?#]+)/.exec(oldHash);
  if (!match || oldHash === nextHash) { route(); return; }
  const moduleId = decodeURIComponent(match[1]);
  const pending = openedStudyParts.get(moduleId);
  if (!pending?.size) { route(); return; }
  // Restaurar la URL sin otro hashchange: el router no destruirá el diálogo.
  history.replaceState(history.state, '', oldHash || (location.pathname + location.search));
  const entries = [...pending.entries()];
  const list = entries.map(([, title]) => '<li>' + esc(title) + '</li>').join('');
  const d = dialog('Antes de salir del módulo',
    '<p>Has abierto este material, pero todavía no confirmaste que lo has estudiado:</p>' +
    '<ul class="study-exit-list">' + list + '</ul>' +
    '<p>Si ya lo leíste, puedes marcarlo como completado. Si todavía no lo revisaste, elige «Ahora no». No se guardará como completado.</p>' +
    '<div class="study-exit-actions"><button class="btn ok" id="studyExitComplete"><i class="fas fa-check"></i> Sí, marcar como completado</button>' +
    '<button class="btn sec" id="studyExitCancel">Ahora no, todavía no lo leí</button></div>');
  $('#studyExitComplete').onclick = async () => {
    const btn = $('#studyExitComplete'); btn.disabled = true; $('#studyExitCancel').disabled = true;
    try {
      for (const [index] of entries) await API.call('setProgreso', { asigId: S.asigId, moduleId, pageIndex: Number(index), tipo: 'pagina', completado: true });
      openedStudyParts.delete(moduleId); d.close(); await loadAsigData();
      toast('¡Listo! Tu progreso quedó guardado.'); location.hash = nextHash;
    } catch (err) {
      toast('No se pudo guardar todo el progreso: ' + err.message); btn.disabled = false; $('#studyExitCancel').disabled = false;
    }
  };
  $('#studyExitCancel').onclick = () => { openedStudyParts.delete(moduleId); d.close(); location.hash = nextHash; };
}
window.addEventListener('hashchange', handleStudyExit);
/* ---------- renderizadores de contenido ---------- */
const docHtml = txt => String(txt || '').split(/\n\n+/).map(b => {
  let html = '', ul = false;
  b.split('\n').forEach(l => {
    if (/^##\s+/.test(l)) { if (ul) { html += '</ul>'; ul = false; } html += `<h4>${esc(l.replace(/^##\s+/, ''))}</h4>`; }
    else if (/^-\s+/.test(l)) { if (!ul) { html += '<ul>'; ul = true; } html += `<li>${esc(l.replace(/^-\s+/, ''))}</li>`; }
    else if (l.trim()) { if (ul) { html += '</ul>'; ul = false; } html += `<p>${esc(l)}</p>`; }
  });
  return html + (ul ? '</ul>' : '');
}).join('');
const pageDoneButton = (moduleId, index, progress, label = 'Marcar como estudiado', requiresOpen = false, title = '') => {
  const key = moduleId + ':' + index, done = (progress || []).some(x => x.tipo === 'pagina' && x.itemId === key && x.completado);
  return '<div class="study-page-action"><span class="tag ' + (done ? 'done' : 'prog') + '">' + (done ? 'Parte completada' : requiresOpen ? 'Abre el material para continuar' : 'Pendiente') + '</span><button class="btn ' + (done ? 'sec' : 'ok') + ' sm" data-module-id="' + esc(moduleId) + '" data-page-complete="' + index + '" data-page-title="' + esc(title || ('Parte ' + (Number(index) + 1))) + '" ' + (done || requiresOpen ? 'disabled' : '') + '><i class="fas fa-check"></i> ' + (done ? 'Completado' : label) + '</button></div>';
};
const vocabHtml = (c, moduleId = '', progress = []) => { try { const rows = JSON.parse(c).filas || []; return '<div class="vw-grid">' + rows.map((r,i) => '<div class="vw"><span class="vw-g gk">' + esc(r[0]) + '</span><span class="vw-e">' + esc(r[1] || '') + '</span>' + (r[2] ? '<small>' + esc(r[2]) + '</small>' : '') + (moduleId ? pageDoneButton(moduleId,i,progress,'Marcar aprendido') : '') + '</div>').join('') + '</div>'; } catch { return '<p>Sin datos.</p>'; } };
const isSafeLessonPath = value => {
  const path = String(value || '').trim().replace(/^\/+/, '');
  const parts = path.split('/');
  const isLesson = parts.length === 3 && parts[0].toLowerCase() === 'contenido' && /^leccion\d+$/i.test(parts[1]);
  const isAsset = parts.length === 2 && parts[0].toLowerCase() === 'assets';
  if (!isLesson && !isAsset) return false;
  const name = parts[parts.length - 1];
  if (!name || name === '.' || name === '..' || ['\\', '?', '#', '<', '>', ':', '"', '|', '*'].some(ch => name.includes(ch))) return false;
  return isAsset ? /\.pdf$/i.test(name) : /\.(?:html?|pdf)$/i.test(name);
};
const lessonMedia = raw => {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return ''; }
  if (u.protocol !== 'https:') return '';
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const found = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/);
    const id = found?.[1] || (u.searchParams.get('id') || '');
    if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return '<a class="btn sec" href="' + esc(u.href) + '" target="_blank" rel="noopener noreferrer">Abrir recurso de Drive <i class="fas fa-arrow-up-right-from-square"></i></a>';
    const embed = 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview';
    return '<div class="lesson-video-wrap"><iframe class="lesson-video-frame" src="' + esc(embed) + '" title="Reproductor de Google Drive" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe></div>';
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? u.pathname.split('/').filter(Boolean)[0] : (u.searchParams.get('v') || u.pathname.match(/\/embed\/([A-Za-z0-9_-]+)/)?.[1]);
    if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return '<div class="lesson-video-wrap"><iframe class="lesson-video-frame" src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '" title="Reproductor de YouTube" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>';
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = u.pathname.match(/(?:video\/)?(\d+)/)?.[1];
    if (id) return '<div class="lesson-video-wrap"><iframe class="lesson-video-frame" src="https://player.vimeo.com/video/' + id + '" title="Reproductor de Vimeo" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div>';
  }
  if (/\.(mp4|webm|ogv)$/.test(u.pathname.toLowerCase())) return '<div class="lesson-video-wrap"><video class="lesson-video-native" controls preload="metadata"><source src="' + esc(u.href) + '"></video></div>';
  return '<a class="btn sec" href="' + esc(u.href) + '" target="_blank" rel="noopener noreferrer"><i class="fas fa-arrow-up-right-from-square"></i> Abrir enlace externo</a>';
};
const leccionHtml = (c, moduleId = '', progress = []) => { try {
  const data = JSON.parse(c), pages = data.paginas || [];
  const cards = pages.map((p, i) => {
    const raw = String(p.src || '').trim(); let url = raw; while (url.startsWith('/')) url = url.slice(1);
    const localSafe = isSafeLessonPath(url);
    const href = localSafe ? new URL(url.split('/').map(encodeURIComponent).join('/'), document.baseURI).href : '';
    const external = raw.toLowerCase().startsWith('https://') ? lessonMedia(raw) : '';
    const openHref = href || (raw.toLowerCase().startsWith('https://') ? raw : '');
    const openLink = openHref ? '<a class="btn sec sm" data-study-open="' + i + '" href="' + esc(openHref) + '" target="_blank" rel="noopener noreferrer"><i class="fas fa-book-open"></i> Abrir página completa</a>' : '';
    const body = [String(p.contenido || '').trim() ? '<div class="doc lesson-page-content">' + docHtml(p.contenido) + '</div>' : '', external ? external.replace('<a class="btn sec"', '<a class="btn sec" data-study-open="' + i + '"') : (href ? '<a class="btn sec" data-study-open="' + i + '" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer"><i class="fas fa-arrow-up-right-from-square"></i> Abrir material de lectura</a>' : ''), openLink].filter(Boolean).join('');
    return '<article class="card lesson-page"><span class="tag navy">Parte ' + (i + 1) + '</span><h3>' + esc(p.t || 'Material de estudio') + '</h3>' + (body || '<span class="tag">Añade texto, un video o una ruta válida</span>') + (moduleId ? pageDoneButton(moduleId,i,progress, 'Marcar como completado', !!openHref, p.t || ('Parte ' + (i + 1))) : '') + '</article>';
  }).join('');
  return '<section class="lesson-intro card"><div class="lesson-time"><i class="fas fa-clock"></i> ' + Number(data.min || 0) + ' min</div><p>' + esc(data.desc || '') + '</p></section><div class="grid gA lesson-pages">' + cards + '</div>';
} catch { return '<p>No se pudo interpretar el contenido de esta lección.</p>'; } };
const recursosHtml = (c, moduleId = '', progress = [], compact = false) => { try {
  const items = JSON.parse(c).items || [];
  return '<div class="' + (compact ? 'ib-resource-list' : 'grid gA') + '">' + items.map((r,i) => {
    const url = String(r.u || ''), safe = url.toLowerCase().startsWith('https://') ? url : '';
    const kind = r.k || (url.toLowerCase().endsWith('.html') || url.toLowerCase().endsWith('.htm') ? 'html' : ['.png','.jpg','.jpeg','.webp','.gif'].some(ext => url.toLowerCase().includes(ext)) ? 'image' : 'link');
    const icon = kind === 'image' ? 'fa-image' : kind === 'html' ? 'fa-file-code' : safe ? 'fa-file-powerpoint' : 'fa-hourglass';
    const media = !compact && safe && kind === 'image' ? '<a data-study-open="' + i + '" href="' + esc(safe) + '" target="_blank" rel="noopener"><img class="res-img" src="' + esc(safe) + '" alt="' + esc(r.t) + '" loading="lazy"></a>' : !compact && safe && kind === 'html' ? '<iframe class="res-html" data-study-open="' + i + '" data-html-src="' + esc(safe) + '" title="' + esc(r.t) + '" sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy"></iframe>' : '';
    const action = safe ? '<a class="btn sec sm" data-study-open="' + i + '" href="' + esc(safe) + '" target="_blank" rel="noopener"><i class="fas fa-up-right-from-square"></i> ' + esc(r.b || 'Abrir recurso') + '</a>' : '';
    if (compact) return '<article class="ib-resource-row"><span class="ib-resource-icon"><i class="fas ' + icon + '"></i></span><div class="ib-resource-copy"><h3>' + esc(r.t) + '</h3><p>' + esc(r.d || '') + '</p></div><div class="ib-resource-actions">' + action + (!safe ? '<span class="tag">Enlace no disponible</span>' : '') + (moduleId ? pageDoneButton(moduleId,i,progress,'Marcar como completado',!!safe,r.t || ('Recurso ' + (i + 1))) : '') + '</div></article>';
    return '<div class="card res"><i class="fas ' + icon + ' big"></i><h3>' + esc(r.t) + '</h3><p>' + esc(r.d || '') + '</p>' + media + action + (!safe ? '<span class="tag">Recurso sin URL válida</span>' : '') + (moduleId ? pageDoneButton(moduleId,i,progress,'Marcar como completado',!!safe,r.t || ('Recurso ' + (i + 1))) : '') + '</div>';
  }).join('') + '</div>';
} catch { return '<p>Sin datos.</p>'; } };
async function cargarRecursosHtml() {
  for (const frame of $$('#view iframe[data-html-src]')) {
    const src = frame.dataset.htmlSrc;
    try {
      const response = await fetch(src, { credentials: 'omit', cache: 'no-store' });
      if (!response.ok) throw new Error('No se pudo cargar el recurso HTML.');
      const html = await response.text();
      const base = new URL('.', src).href;
      const baseTag = '<base href="' + base.replace(/"/g, '%22') + '">';
      frame.srcdoc = /<head[^>]*>/i.test(html)
        ? html.replace(/<head[^>]*>/i, head => head + baseTag)
        : baseTag + html;
    } catch {
      frame.srcdoc = '<!doctype html><meta charset="utf-8"><p style="font:16px sans-serif;padding:1rem">No se pudo cargar este recurso. Comprueba la conexión.</p>';
    }
  }
}

/* ---------- vistas del estudiante ---------- */
const VIEW = {};

VIEW.ib = () => {
  const cards = S.gruposIB.map(g =>
    '<article class="card asigcard"><div class="hd"><span class="ic"><i class="fas fa-building-columns"></i></span><div><h3>' + esc(g.nombre) + '</h3><small>' + esc(g.ubicacion || 'Localidad no especificada') + '</small></div></div>' +
    '<div class="grid g2" style="margin:.9rem 0"><div class="stat"><b>' + g.estudiantes + '</b><span>Estudiantes</span></div><div class="stat"><b>' + g.asignaturas + '</b><span>Asignaturas</span></div></div>' +
    '<a class="btn" href="#/ib-grupo/' + encodeURIComponent(g.id) + '"><i class="fas fa-arrow-right"></i> Abrir IB</a></article>'
  ).join('');
  return '<div class="ph"><h2>Institutos Bíblicos</h2><p>Administra los centros locales. Cada IB mantiene su matrícula y seguimiento; las asignaturas comparten un único contenido académico.</p></div>' +
    '<div class="rowtools"><button class="btn" data-act="ibgroupnew"><i class="fas fa-plus"></i> Crear nuevo IB</button><span class="tag navy">' + S.gruposIB.length + ' centros</span></div>' +
    '<div class="grid gA">' + (cards || '<div class="empty">Todavía no hay IB registrados.</div>') + '</div>';
};
VIEW['ib-grupo'] = () => {
  const g = S.ibGroup;
  if (!g) return '<div class="notice">No se pudo cargar el IB.</div>';
  const students = g.estudiantes.map(e => '<tr><td><b>' + esc(e.nombre) + '</b></td><td class="mono">' + esc(e.usuario) + '</td><td>' + esc(e.estado) + '</td></tr>').join('');
  const subjects = g.asignaturas.map(x => '<tr><td><b>' + esc(x.nombre) + '</b></td><td>' + esc(x.profesor) + '</td><td><div style="display:flex;gap:.4rem;flex-wrap:wrap"><button class="btn sec sm" data-act="ibprofassign" data-id="' + esc(x.id) + '" data-group="' + esc(g.grupo.id) + '">Asignar profesor</button><button class="btn sec sm" data-act="ibopenasig" data-id="' + esc(x.id) + '">Abrir contenido</button></div></td></tr>').join('');
  return '<div class="ph"><p><a class="btn sec sm" href="#/ib"><i class="fas fa-arrow-left"></i> Todos los IB</a></p><h2>' + esc(g.grupo.nombre) + '</h2><p>' + esc(g.grupo.ubicacion || '') + ' · ' + g.estudiantes.length + ' estudiantes · ' + g.asignaturas.length + ' asignaturas</p></div>' +
    '<div class="rowtools"><button class="btn" data-act="ibstudentsadd" data-id="' + esc(g.grupo.id) + '"><i class="fas fa-user-plus"></i> Matricular estudiantes</button><button class="btn gold" data-act="ibsubjectnew" data-id="' + esc(g.grupo.id) + '"><i class="fas fa-plus"></i> Crear asignatura nueva</button><button class="btn sec" data-act="ibimportsubject" data-id="' + esc(g.grupo.id) + '"><i class="fas fa-book-open"></i> Incorporar asignatura existente</button>' + (!esIBDirector() ? '<button class="btn sec" data-act="ibdirector" data-id="' + esc(g.grupo.id) + '"><i class="fas fa-user-tie"></i> Asignar director</button>' : '') + '</div>' +
    '<div class="card" style="margin-bottom:1rem"><h3><i class="fas fa-user-tie"></i> Dirección de este IB</h3>' + ((g.directores || []).map(d => '<p style="margin:.35rem 0"><b>' + esc(d.nombre) + '</b> <small>' + esc(d.usuario) + '</small></p>').join('') || '<p class="muted">Todavía no hay un director asignado.</p>') + '</div>' +
     '<p class="notice">Abre el contenido de una asignatura para crear módulos, exámenes, anuncios, gestionar el foro y consultar el progreso de sus estudiantes.</p>' +
    '<div class="card tw"><h3>Estudiantes de este IB</h3><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Estado</th></tr></thead><tbody>' + (students || '<tr><td colspan="3">Aún no hay estudiantes.</td></tr>') + '</tbody></table></div>' +
    '<div class="card tw" style="margin-top:1rem"><h3>Asignaturas matriculadas</h3><table><thead><tr><th>Asignatura</th><th>Profesor de este IB</th><th></th></tr></thead><tbody>' + (subjects || '<tr><td colspan="3">Importa una asignatura para comenzar.</td></tr>') + '</tbody></table></div>';
};

VIEW.inicio = () => esStaff() ? VIEW.resumen() : (() => {
  const todas = S.anunciosTodas || [];
  const anns = todas.flatMap(x => x.anuncios.map(an => ({ ...an, asig: x.asig })))
    .sort((x, y) => (y.pin ? 1 : 0) - (x.pin ? 1 : 0) || (y.fecha > x.fecha ? 1 : -1)).slice(0, 6);
  return `<div class="ph"><h2>Bienvenido, ${esc(S.sesion.nombre.split(' ')[0])}</h2>
  <p>Estas son las asignaturas en las que estás matriculado. Toca una para abrir su panel.</p></div>
  <div class="card stat" style="margin-bottom:1rem"><i class="fas fa-chart-line"></i><div><b>${S.promedioGeneral?.promedio == null ? '—' : S.promedioGeneral.promedio + '%'}</b><span>Promedio acumulado · ${S.promedioGeneral?.evaluaciones || 0} evaluaciones calificadas</span></div></div>
  <div class="grid gA">${S.asigs.map(a => `<article class="card asigcard" style="border-top:5px solid ${esc(a.color || '#14385c')}">
    <h3>${esc(a.nombre)}</h3>
    <p style="color:var(--mut);font-size:.88rem">${esc(a.descripcion || '')}</p>
    <p style="font-size:.8rem;color:var(--mut);margin-bottom:.8rem"><i class="fas fa-chalkboard-user"></i> ${esc(a.profesorNombre || 'Profesor por asignar')}</p>
    <button class="btn" data-act="asigopen" data-id="${a.id}"><i class="fas fa-arrow-right"></i> Entrar a la asignatura</button></article>`).join('')
    || '<div class="empty"><i class="fas fa-inbox"></i>Aún no estás matriculado en ninguna asignatura.</div>'}</div>
  <h3 style="margin:1.6rem 0 .8rem"><i class="fas fa-bullhorn"></i> Anuncios recientes</h3>
  <div class="grid">${anns.map(an => `<article class="card ann ${an.pin ? 'pin' : ''}"><div class="ahd"><span class="tag navy">${esc(an.asig.nombre)}</span><span class="tag">${esc(an.tag || 'Aviso')}</span><small>${fmtDT(an.fecha)}${an.autor ? ' · ' + esc(an.autor) : ''}</small></div><h3>${esc(an.titulo)}</h3><p>${esc(an.cuerpo)}</p></article>`).join('') || '<div class="empty"><i class="fas fa-bullhorn"></i>No hay anuncios por ahora.</div>'}</div>`;
})();
function studentGradeCard(){
 const g=S.studentGradebook||{items:[],evaluaciones:[],promedio:0,pesoConfigurado:0,evaluacionesRegistradas:0};
 const items=Array.isArray(g.items)?g.items:[], done=Number(g.evaluacionesRegistradas||0), avg=Number(g.promedio||0);
 return '<section class="card student-grade-card"><div class="rowtools"><div><h3><i class="fas fa-chart-column"></i> Mis calificaciones</h3><p class="muted">Seguimiento de las evaluaciones de esta asignatura.</p></div><span class="tag navy">'+done+' / '+items.length+' registradas</span></div><div class="grid g3 grade-stats"><div class="stat"><i class="fas fa-chart-line"></i><div><b>'+avg.toFixed(2)+'/100</b><span>Promedio acumulado</span></div></div><div class="stat"><i class="fas fa-clipboard-check"></i><div><b>'+done+'</b><span>Evaluaciones calificadas</span></div></div><div class="stat"><i class="fas fa-list-ol"></i><div><b>'+items.length+'</b><span>Evaluaciones del curso</span></div></div></div><div class="table-scroll"><table><thead><tr><th>Evaluación</th><th>Nota</th><th>Puntos aportados</th><th>Ponderación</th><th>Estado</th></tr></thead><tbody>'+items.map(it=>'<tr><td>'+esc(it.titulo)+'</td><td>'+(it.nota==null?'—':Number(it.nota).toFixed(2)+'/100')+'</td><td>'+Number(it.puntos||0).toFixed(2)+'</td><td>'+Number(it.peso||0).toFixed(2)+' pts</td><td>'+(it.nota==null?'<span class="tag prog">Pendiente</span>':'<span class="tag done">Calificada</span>')+'</td></tr>').join('')+'</tbody></table></div><p class="hint">Solo puedes consultar tus calificaciones. Las notas son registradas por el profesor o se generan automáticamente al calificar un examen.</p></section>';
}
VIEW.panel = () => (() => {
  const pr = progresoDe(S.sesion.usuario), a = asig();
  const conNota = S.examenes.filter(x => x.visible !== false && S.misNotas.some(n => n.examenId === x.id));
  const pend = S.examenes.filter(x => x.visible !== false).find(x => !S.misNotas.some(n => n.examenId === x.id));
  const an = S.anuncios[0];
  const foroAbierto = a?.chatAbierto === 'Si';
  return `<div class="ph"><p style="margin:0 0 .5rem"><a class="btn sec sm" href="#/mis"><i class="fas fa-arrow-left"></i> Mis asignaturas</a></p><h2>${esc(a?.nombre || 'Asignatura')}</h2>
  <p>${esc(a?.descripcion || '')}${a?.profesorNombre ? ' · ' + esc(a.profesorNombre) : ''}</p></div>
  ${pend ? `<div class="banner"><div class="grow"><h2>Pendiente ahora</h2><p>Tienes un quiz disponible para practicar.</p><a class="btn sm gold" style="margin-top:.9rem" href="#/examen/${pend.id}"><i class="fas fa-clipboard-check"></i> ${notaTxt(S.misNotas.find(n => n.examenId === pend.id)) ? 'Reintentar' : 'Realizar'}: ${esc(pend.titulo)}</a></div>${ring(pr.pct)}</div>` : ''}
  <div class="grid g4" style="margin-bottom:1.2rem">
    <div class="card stat"><i class="fas fa-layer-group"></i><div><b>${pr.done}/${pr.tot}</b><span>Módulos y quizzes completados</span></div></div>
    <div class="card stat"><i class="fas fa-clipboard-check"></i><div><b>${conNota.length}/${S.examenes.filter(x => x.visible !== false).length}</b><span>Quizzes con nota</span></div></div>
    <div class="card stat"><i class="fas fa-bullhorn"></i><div><b>${unseen() || '0'}</b><span>Anuncios nuevos</span></div></div>
    <a class="card stat" href="#/foro" style="text-decoration:none;color:inherit"><i class="fas fa-comments"></i><div><b style="font-size:1.1rem">${foroAbierto ? 'Abierto' : 'Cerrado'}</b><span>Foro de dudas</span></div></a></div>
  ${studentGradeCard()}
  <div class="grid g2">
    <div class="card"><h3><i class="fas fa-bullhorn"></i> Último anuncio</h3>${an ? `<p><b>${esc(an.titulo)}</b></p><p style="color:var(--mut);font-size:.9rem;margin:.3rem 0 .8rem">${esc(an.cuerpo.slice(0, 160))}${an.cuerpo.length > 160 ? '…' : ''}</p><a class="btn sec sm" href="#/anuncios">Ver anuncios</a>` : '<p style="color:var(--mut)">Sin anuncios.</p>'}</div>
    <div class="card"><h3><i class="fas fa-layer-group"></i> Módulos</h3><ul class="list">${S.pestanas.filter(x => x.visible !== false).slice(0, 5).map(m => {
      const done = moduleIsDone(S.sesion.usuario,m);
      return `<li><i class="fas ${esc(m.icono || 'fa-book')}"></i><div>${esc(m.titulo)}<small>${TIPOS[m.tipo]?.[0] || m.tipo}</small></div>${done ? '<span class="tag done">Completado</span>' : `<a class="btn sec sm" href="#/modulo/${m.id}">Abrir</a>`}</li>`;
    }).join('') || '<li><i class="fas fa-circle-info"></i><div>Aún no hay módulos<small>El profesor los publicará pronto</small></div></li>'}</ul></div></div>`;
})();
VIEW.modulos = () => {
  if (esStaff()) return VIEW.gestionModulos();
  const pr = progresoDe(S.sesion.usuario);
  return `<div class="ph"><h2>Módulos</h2><p>${esc(asig()?.nombre || '')} · ${pr.done} de ${pr.tot} completados</p></div>
  <div class="grid gA">${S.pestanas.filter(x => x.visible !== false).map(m => {
    const done = S.progreso.some(y => y.usuario === S.sesion.usuario && y.tipo === 'pestaña' && y.itemId === m.id && y.completado);
    return `<article class="card mod"><div class="hd"><span class="ic"><i class="fas ${esc(m.icono || 'fa-book')}"></i></span><div><span class="tag navy">${TIPOS[m.tipo]?.[0] || m.tipo}</span><h3 style="margin-top:.3rem">${esc(m.titulo)}</h3></div></div>
    <a class="btn ${done ? 'sec' : ''}" href="#/modulo/${m.id}">${done ? 'Repasar' : 'Abrir módulo'}</a></article>`;
  }).join('') || '<div class="empty"><i class="fas fa-layer-group"></i>Aún no hay módulos publicados.</div>'}</div>`;
};
VIEW.modulo = id => {
  const m = S.pestanas.find(x => x.id === id); if (!m) return '<div class="notice">Módulo no encontrado.</div>';
  const moduleData = (() => { try { return JSON.parse(m.contenido || '{}'); } catch { return {}; } })();
  const unitCount = m.tipo === 'leccion' ? (moduleData.paginas || []).length : m.tipo === 'recursos' ? (moduleData.items || []).length : m.tipo === 'vocabulario' ? (moduleData.filas || []).length : 1;
  const pageProgress = S.progreso.filter(y => y.tipo === 'pagina');
  const doneCount = Array.from({length: unitCount}, (_,i) => pageProgress.some(y => y.itemId === m.id + ':' + i && y.completado)).filter(Boolean).length;
  const done = unitCount > 0 && doneCount === unitCount;
  const cuerpo = m.tipo === 'leccion' ? leccionHtml(m.contenido,m.id,pageProgress) : m.tipo === 'vocabulario' ? vocabHtml(m.contenido,m.id,pageProgress) : m.tipo === 'recursos' ? recursosHtml(m.contenido,m.id,pageProgress,asig()?.id === 'asig-teol-sist-i') : m.tipo === 'enlace'
    ? `<div class="card" style="display:flex;gap:1rem;align-items:center;flex-wrap:wrap"><div class="grow"><h3 style="margin:0">Recurso externo</h3><p style="color:var(--mut);font-size:.9rem">${esc(m.contenido || '')}</p></div><a class="btn" href="${esc(m.contenido || '#')}" target="_blank" rel="noopener"><i class="fas fa-up-right-from-square"></i> Abrir</a></div>` + (esEst() ? pageDoneButton(m.id,0,pageProgress,'Marcar recurso revisado') : '')
    : `<div class="doc">${docHtml(m.contenido)}</div>` + (esEst() ? pageDoneButton(m.id,0,pageProgress,'Marcar lectura como estudiada') : '');
  return `${esStaff() ? `<div class="notice" style="margin-bottom:1rem"><i class="fas fa-eye"></i> Vista previa del estudiante: estás leyendo este módulo en su formato de publicación, sin registrar progreso.</div><p class="module-back-row"><a class="btn sec sm" href="#/modulos"><i class="fas fa-arrow-left"></i> Volver a módulos y edición</a></p>` : `<p class="module-back-row"><a class="btn sec module-back-btn" href="#/modulos"><i class="fas fa-arrow-left"></i><span>Todos los módulos</span></a></p>`}
  <div class="ph"><h2>${esc(m.titulo)}</h2><p><span class="tag navy"><i class="fas ${esc(m.icono || 'fa-book')}"></i> ${TIPOS[m.tipo]?.[0] || m.tipo}</span></p></div>
  <div class="card" style="margin-bottom:1.1rem">${cuerpo}</div>
  ${esEst() ? `<div class="module-progress-summary"><strong>${doneCount} de ${unitCount} partes completadas</strong><span class="tag ${done ? 'done' : 'prog'}">${done ? 'Módulo completado' : 'Completa todas las partes para finalizar'}</span></div>` : ''}`;
};

VIEW.evaluaciones = () => {
  // Vista tolerante a respuestas parciales: el panel de exportación y la tabla
  // deben aparecer incluso si algún registro de calificación viene incompleto.
  const raw = S.gradebook && typeof S.gradebook === 'object' ? S.gradebook : {};
  const items = Array.isArray(raw.items) ? raw.items.filter(x => x && typeof x === 'object') : [];
  const students = Array.isArray(raw.students) ? raw.students.filter(x => x && typeof x === 'object') : [];
  const safeNum = (v, d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
  const itemHeads = items.map(it => '<th class="grade-col"><span>'+esc(it.titulo || 'Evaluación')+'</span><small>'+safeNum(it.peso).toFixed(2)+' pts · '+(it.tipo==='exam'?'Examen':it.tipo==='exam_group'?'Promedio de exámenes':'Manual')+'</small></th>').join('');
  const rows = students.map(st => {
    const grades = st.grades && typeof st.grades === 'object' ? st.grades : {};
    // El indicador se deriva de la misma nota visible en la tabla. No depende
    // de que exista una segunda fila en subject_grade_final_records.
    const manualFinalItem = items.find(it => {
      const title = String(it.titulo || '').toLowerCase();
      return (it.tipo === 'manual' || it.tipo === 'manual') && title.includes('examen') && title.includes('final');
    });
    const manualFinalGrade = manualFinalItem ? grades[manualFinalItem.id] : null;
    // La columna manual "Examen Final" es la fuente vigente. El registro
    // separado puede conservar una nota anterior y no debe tapar el cambio.
    const finalScoreForDisplay = manualFinalGrade
      ? safeNum(manualFinalGrade.score) / Math.max(1, safeNum(manualFinalItem.maximo, 100)) * 100
      : st.notaExamenFinal != null ? safeNum(st.notaExamenFinal) : null;
    const cells = items.map(it => {
      const v = grades[it.id];
      if (it.tipo === 'exam' || it.tipo === 'exam_group') {
        return '<td class="grade-cell">'+(v ? '<b>'+safeNum(v.rawScore).toFixed(1)+'/'+safeNum(v.rawTotal,100).toFixed(1)+'</b><small>'+safeNum(v.score).toFixed(1)+'%</small>' : '<span class="muted">—</span>')+'</td>';
      }
      return '<td class="grade-cell"><input class="grade-input" type="number" min="0" max="'+safeNum(it.maximo,100)+'" step="0.01" value="'+(v ? safeNum(v.score) : '')+'" placeholder="—" data-grade-item="'+esc(it.id||'')+'" data-grade-user="'+esc(st.usuario||'')+'" aria-label="Nota de '+esc(st.nombre||st.usuario||'estudiante')+' en '+esc(it.titulo||'evaluación')+'"><small>/ '+safeNum(it.maximo,100)+'</small></td>';
    }).join('');
    return '<tr><td class="student-grade-name"><b>'+esc(st.nombre||'Sin nombre')+'</b><small>'+esc(st.usuario||'')+' · '+esc(st.grupo||'')+'</small></td>'+cells+'<td class="grade-total"><b>'+safeNum(st.acumulado).toFixed(2)+'</b><small>/ 100 pts</small></td><td><button class="btn sec sm" data-act="finalgrade" data-user="'+esc(st.usuario||'')+'">Nota de examen final</button><small class="grade-final">'+(finalScoreForDisplay==null?'Examen: sin registrar':'Examen: '+finalScoreForDisplay.toFixed(2)+'/100')+'<br>'+(st.notaCursoRegistrada==null?'Curso: pendiente de cierre':'Curso registrado: '+safeNum(st.notaCursoRegistrada).toFixed(2)+'/100')+'</small></td></tr>';
  }).join('');
  const exams = (Array.isArray(S.examenes)?S.examenes:[]).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.titulo)+'</option>').join('');
  const evalGroups = S.programaActivo==='ib' ? (S.ibStudentsGroups||[]).map(x=>({value:x.id,label:x.nombre})) : [...new Set((S.matriculados||[]).map(x=>String(x.grupo||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')).map(x=>({value:x,label:x}));
  const selectedGroup = S.programaActivo==='ib' ? S.studentsGroupId : S.evalGroupName;
  const groupSelect = evalGroups.length > 1 ? '<div class="fld"><label>Grupo para consultar y exportar</label><select id="evalgroupselect"><option value="">Todos los grupos</option>'+evalGroups.map(x=>'<option value="'+esc(x.value)+'" '+(x.value===selectedGroup?'selected':'')+'>'+esc(x.label)+'</option>').join('')+'</select></div>' : evalGroups.length === 1 ? '<div class="fld"><label>Grupo</label><div class="notice">'+esc(evalGroups[0].label)+'</div></div>' : '';
  const asigName = (asig() && asig().nombre) || raw.asigNombre || 'Asignatura seleccionada';
  const exportPanel = '<div class="card grade-export-panel"><div class="rowtools"><div><h3>Exportar calificaciones</h3><p class="muted">Descarga el registro completo del grupo o el acta oficial del examen final.</p></div>'+groupSelect+'</div><div class="export-actions"><button type="button" class="btn sec" data-act="gradepdf"><i class="fas fa-file-pdf"></i> Descargar PDF · Todas las evaluaciones</button><button type="button" class="btn sec" data-act="gradexlsx"><i class="fas fa-file-excel"></i> Descargar Excel · Todas las evaluaciones</button><button type="button" class="btn gold" data-act="gradeacta"><i class="fas fa-file-excel"></i> Descargar Excel · Acta de examen final</button></div></div>';
  return '<div class="ph"><span class="tag navy">Libro de calificaciones</span><h2>Evaluaciones · '+esc(asigName)+'</h2><p>Registra las calificaciones de cada estudiante. Las notas de los exámenes se incorporan automáticamente.</p></div>'+
    (S.gradebookError?'<div class="notice"><i class="fas fa-triangle-exclamation"></i> No se pudo cargar la lista: '+esc(S.gradebookError)+' <button class="btn sec sm" data-act="gradebookretry">Reintentar carga</button></div>':'')+
    '<div class="notice" style="margin-bottom:1rem"><b>Diagnóstico de carga:</b> '+students.length+' estudiantes recibidos · '+items.length+' evaluaciones · asignatura '+esc(S.asigId||'no seleccionada')+'.</div>'+
    exportPanel+
    '<div class="grid g3 grade-stats"><div class="card stat"><i class="fas fa-users"></i><div><b>'+students.length+'</b><span>Estudiantes matriculados</span></div></div><div class="card stat"><i class="fas fa-chart-line"></i><div><b>'+safeNum(raw.promedioGrupo).toFixed(2)+'</b><span>Promedio acumulado del grupo</span></div></div><div class="card stat"><i class="fas fa-scale-balanced"></i><div><b>'+safeNum(raw.pesoConfigurado).toFixed(2)+' / 100</b><span>Ponderación configurada</span></div></div></div>'+
    '<div class="card grade-config"><div class="rowtools"><div><h3>Clave de evaluación</h3><p class="muted">Ejemplo: nota 100 × 0,25 = 25 puntos. Una apreciación directa de 15 puntos se registra sobre 15.</p></div><button class="btn" data-act="gradeitemnew"><i class="fas fa-plus"></i> Añadir evaluación</button></div><div class="grade-items">'+(items.map(it=>'<div class="grade-item"><div><b>'+esc(it.titulo||'Evaluación')+'</b><small>'+(it.tipo==='exam_group'?'Promedio de todos los exámenes':it.tipo==='exam'?'Examen automático':'Evaluación manual')+' · escala '+safeNum(it.maximo,100)+' · peso '+safeNum(it.peso)+' pts'+(it.modo==='direct'?' · directa':' · ponderada')+'</small></div><div><button class="ibtn" data-act="gradeitemedit" data-id="'+esc(it.id||'')+'" title="Editar"><i class="fas fa-pen"></i></button><button class="ibtn" data-act="gradeitemdelete" data-id="'+esc(it.id||'')+'" title="Quitar del promedio"><i class="fas fa-xmark"></i></button></div></div>').join('')||'<p class="muted">Todavía no hay evaluaciones. Añade una evaluación manual o configura el peso de los exámenes.</p>')+'</div></div>'+
    '<div class="card tw grade-table-wrap"><table class="grade-table"><thead><tr><th>Estudiante</th>'+itemHeads+'<th>Acumulado</th><th>Examen final / registro</th></tr></thead><tbody>'+(rows||'<tr><td colspan="'+(items.length+3)+'" class="empty">'+(S.gradebookError?'No se pudo recuperar la lista. Reintenta la carga.':'El servidor devolvió cero estudiantes para esta asignatura o grupo.')+'</td></tr>')+'</tbody></table></div><p class="hint">El acumulado suma los puntos ponderados obtenidos. Las evaluaciones sin nota no aportan puntos todavía.</p>';
};
VIEW.certificacion = () => '<div class="ph"><span class="tag navy">Secretaría académica</span><h2>Certificación de notas</h2><p>Selecciona un estudiante para consultar su historial de evaluaciones, promedio y notas finales.</p></div><div class="card"><form id="transcriptSearch" class="rowtools"><div class="fld" style="flex:1;min-width:220px"><label for="transcriptUser">Estudiante</label><select id="transcriptUser" required><option value="">Selecciona un estudiante…</option>'+S.estudiantes.slice().sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||''),'es')).map(st=>'<option value="'+esc(st.usuario)+'" '+(S.transcript?.estudiante?.usuario===st.usuario?'selected':'')+'>'+esc(st.nombre)+' · '+esc(st.usuario)+(st.grupo?' · '+esc(st.grupo):'')+'</option>').join('')+'</select></div><button class="btn" type="submit" '+(!S.estudiantes.length?'disabled':'')+'><i class="fas fa-search"></i> Consultar expediente</button></form>'+(S.estudiantes.length?'':'<p class="hint">No hay estudiantes disponibles en el alcance de esta cuenta o asignatura.</p>')+'</div>'+
(S.transcript?'<div class="card transcript-card"><div class="rowtools"><div><h3>'+esc(S.transcript.estudiante.nombre)+'</h3><p class="muted">'+esc(S.transcript.estudiante.usuario)+' · '+esc(S.transcript.estudiante.grupo||'')+' · '+esc(S.transcript.estudiante.programa||'')+'</p></div><button class="btn sec" data-act="transcriptpdf"><i class="fas fa-file-pdf"></i> Imprimir / PDF</button></div>'+S.transcript.asignaturas.map(a=>{const evaluaciones=Array.isArray(a.evaluaciones)?a.evaluaciones:[];return '<section class="transcript-subject"><h4>'+esc(a.asignatura||'Asignatura')+'</h4><p>Acumulado: <b>'+Number(a.notaCurso||0).toFixed(2)+'/100</b> · Nota final del curso: <b>'+Number(a.notaCurso||0).toFixed(2)+'/100'+'</b> · Examen final: <b>'+(a.notaExamenFinal==null?'Sin registrar':Number(a.notaExamenFinal).toFixed(2)+'/100')+'</b></p><div class="table-scroll"><table><thead><tr><th>Evaluación</th><th>Nota</th><th>Puntos aportados</th><th>Peso</th></tr></thead><tbody>'+(evaluaciones.length?evaluaciones.map(e=>'<tr><td>'+esc(e.titulo||'Evaluación')+'</td><td>'+(e.nota==null?'—':Number(e.nota).toFixed(2))+'</td><td>'+Number(e.puntos||0).toFixed(2)+'</td><td>'+Number(e.peso||0).toFixed(2)+'</td></tr>').join(''):'<tr><td colspan="4" class="empty">No hay evaluaciones registradas.</td></tr>')+'</tbody></table></div></section>';}).join('')+'</div>':'');

VIEW.examenes = () => {
  if (esStaff()) return VIEW.gestionExamenes();
  return `<div class="ph"><h2>Exámenes</h2><p>Las condiciones de cada evaluación se muestran antes de comenzar. Los intentos y el tiempo se validan en el servidor.</p></div>
  <div class="grid gA">${S.examenes.filter(x => x.visible !== false).map(x => {
    const mis = S.misNotas.filter(n => n.examenId === x.id);
    const mejor = mis.length ? Math.max(...mis.map(n => n.puntaje)) : null;
    const tot = mis.length ? Math.max(...mis.map(n => n.total)) : null;
    const puedeRepetir = !!x.permitirReintento;
    return `<article class="card exam"><div class="hd"><span class="nb">${esc(x.titulo)}</span><span class="tag ${mis.length ? 'done' : 'prog'}">${mis.some(n => n.estadoRevision === 'pending') ? 'Pendiente de revisión' : mejor != null ? `Nota: ${mejor}/${tot}` : 'Sin intento'}</span></div>
    <p style="color:var(--mut);font-size:.9rem">${esc(x.descripcion || '')}</p>
    <div class="info"><span><i class="fas fa-circle-question"></i> ${x.nPreg || '—'} preguntas</span>${x.tiempoLimiteMinutos ? `<span><i class="fas fa-clock"></i> ${x.tiempoLimiteMinutos} min</span>` : '<span><i class="fas fa-infinity"></i> Sin límite de tiempo</span>'}${mis.length ? `<span><i class="fas fa-rotate"></i> ${mis.length} intento${mis.length > 1 ? 's' : ''}</span>` : ''}</div>
    ${mis.length && !puedeRepetir ? '<span class="tag done"><i class="fas fa-check"></i> Entregado · sin reintento</span>' : `<a class="btn" href="#/examen/${x.id}"><i class="fas fa-pen"></i> ${mis.length ? 'Realizar otro intento' : 'Realizar'}</a>`}</article>`;
  }).join('') || '<div class="empty"><i class="fas fa-clipboard-check"></i>Aún no hay exámenes disponibles.</div>'}</div>`;
};
VIEW.examen = id => {
  const x = S.examenActual || S.examenes.find(e => e.id === id);
  if (!x || !x.preguntas) return '<div class="notice">Examen no encontrado.</div>';
  if (S.resExamen) {
    const r = S.resExamen;
    return `<div class="ph"><h2>${esc(x.titulo)}</h2><p>Resultado de tu intento</p></div>
    <div class="card" style="display:flex;gap:1.2rem;align-items:center;margin-bottom:1.2rem">${ring(r.pct, 'dk')}<div><h3 style="margin:0">${r.puntaje} de ${r.totalAutomatico} puntos automáticos</h3><p style="color:var(--mut);font-size:.9rem">${r.pendienteRevision ? 'Tu examen incluye respuestas que debe revisar el profesor. La nota todavía es provisional.' : 'Tu examen fue calificado automáticamente.'}</p></div>
    <span class="grow" style="flex:1"></span><button class="btn sec" data-act="reintentar"><i class="fas fa-rotate"></i> Volver a exámenes</button></div>
    <div class="card"><h3>Resumen de respuestas</h3>${r.detalle.map((d, i) => `<div class="rv ${d.ok === null ? '' : d.ok ? 'ok' : 'bad'}"><div><b>${i + 1}. ${esc(d.texto)}</b><small>${d.ok === null ? 'Pendiente de revisión docente' : d.ok ? 'Correcta' : 'Incorrecta'} · ${d.obtenido}/${d.puntos} puntos</small></div></div>`).join('')}</div>`;
  }
  const previous = S.misNotas.find(n => n.examenId === id);
  if (previous && !x.permitirReintento) return `<div class="ph"><h2>${esc(x.titulo)}</h2><p>Este examen ya fue entregado y no admite otro intento.</p></div>
    <div class="card"><h3>${previous.estadoRevision === 'pending' ? 'Pendiente de revisión del profesor' : 'Calificación final'}</h3><p>${previous.estadoRevision === 'pending' ? 'La parte automática se ha calificado. La nota definitiva aparecerá cuando el profesor revise las respuestas de redacción.' : (previous.puntaje + ' / ' + previous.total + ' puntos')}</p><a class="btn sec" href="#/examenes">Volver a exámenes</a></div>`;
  if (x.tiempoLimiteMinutos && !x.sesionExamen) return `<div class="ph"><h2>${esc(x.titulo)}</h2><p>${esc(x.descripcion || '')}</p></div>
    <div class="card"><div class="notice"><i class="fas fa-clock"></i> Este examen tiene un límite de ${x.tiempoLimiteMinutos} minutos. El contador comenzará cuando pulses «Comenzar examen».</div>
    <p>Prepara tus respuestas. Una vez iniciado el intento, el tiempo seguirá corriendo aunque recargues la página.</p>
    <button class="btn" id="startExam" type="button"><i class="fas fa-play"></i> Comenzar examen</button></div>`;
  return `<div class="ph"><h2>${esc(x.titulo)}</h2><p>${esc(x.descripcion || '')}</p></div>
  ${x.tiempoLimiteMinutos ? `<div class="notice" id="examTimer" role="status"><i class="fas fa-clock"></i> Tiempo límite: ${x.tiempoLimiteMinutos} minutos.</div>` : '<div class="notice"><i class="fas fa-infinity"></i> Este examen no tiene límite de tiempo.</div>'}
  <form id="xf"><div class="card" style="margin-bottom:1.1rem">${x.preguntas.map((q, i) => {
    const meta = q.metadata || {};
    let field = '', promptHtml = esc(q.texto || '');
    if (q.tipo === 'sm' || q.tipo === 'vf') field = `<div class="vopts">${q.opciones.map((o, k) => `<label class="opt"><input type="radio" name="q${i}" value="${k}" required>${esc(o)}</label>`).join('')}</div>`;
    else if (q.tipo === 'red') field = `<div class="fld answer-writing"><label for="q${i}">Tu respuesta escrita</label><textarea id="q${i}" name="q${i}" rows="9" minlength="10" maxlength="12000" required placeholder="Escribe aquí tu respuesta completa. Puedes desarrollar tus ideas, justificar tu análisis y citar el texto cuando corresponda."></textarea><small>Esta respuesta quedará guardada y será revisada por el profesor.</small></div>`;
    else field = `<textarea name="q${i}" rows="5" required placeholder="Escribe tu respuesta…"></textarea>`;
    return `<div class="q"><h4>${i + 1}. ${promptHtml} <span class="pts">· ${q.puntos} puntos · ${q.tipo === 'red' ? 'Revisión docente' : 'Automática'}</span></h4>${field}</div>`;
  }).join('')}</div>
  <button class="btn" type="submit"><i class="fas fa-paper-plane"></i> Enviar examen</button> <button class="btn sec" type="button" data-act="cancelex"><i class="fas fa-xmark"></i> Cancelar</button></form>`;
};
VIEW.anuncios = () => {
  const lista = S.anuncios.map(a => `<article class="card ann ${a.pin ? 'pin' : ''}"><div class="ahd"><span class="tag ${a.pin ? 'prog' : ''}"><i class="fas fa-thumbtack"></i> ${esc(a.tag || 'Aviso')}</span><small>${fmtDT(a.fecha)}${a.autor ? ' · ' + esc(a.autor) : ''}</small></div><h3>${esc(a.titulo)}</h3><p>${esc(a.cuerpo)}</p></article>`).join('');
  if (esEst()) return `<div class="ph"><h2>Anuncios</h2><p>Avisos del profesor de ${esc(asig()?.nombre || 'la asignatura')}.</p></div><div class="grid">${lista || '<div class="empty"><i class="fas fa-bullhorn"></i>No hay anuncios.</div>'}</div>`;
  return VIEW.gestionAnuncios(lista);
};
VIEW.progreso = () => {
  if (esStaff()) return VIEW.matrizProgreso();
  const pr = progresoDe(S.sesion.usuario);
  const modulos = S.pestanas.filter(x => x.visible !== false).map(m => {
    const done = S.progreso.some(y => y.usuario === S.sesion.usuario && y.tipo === 'pestaña' && y.itemId === m.id && y.completado);
    const estado = done ? '<span class="tag done">Completado</span>' : '<span class="tag prog">Pendiente</span>';
    return { titulo: m.titulo, tipo: TIPOS[m.tipo]?.[0] || m.tipo, estado, url: '#/modulo/' + m.id, accion: 'Abrir', done };
  });
  const examenes = S.examenes.filter(x => x.visible !== false).map(x => {
    const n = S.misNotas.filter(y => y.examenId === x.id);
    const mejor = n.length ? Math.max(...n.map(y => y.puntaje)) : null, tot = n.length ? Math.max(...n.map(y => y.total)) : null;
    return { titulo: x.titulo, tipo: 'Quiz', estado: mejor != null ? '<span class="tag done">' + mejor + '/' + tot + '</span>' : '<span class="tag prog">Sin intento</span>', url: '#/examen/' + x.id, accion: n.length ? 'Ver estado' : 'Realizar', done: mejor != null };
  });
  const items = [...modulos, ...examenes];
  const rows = items.map(x => `<article class="student-progress-item"><div class="spi-main"><b>${esc(x.titulo)}</b><small>${esc(x.tipo)}</small></div><div class="spi-foot">${x.estado}<a class="btn sec sm" href="${x.url}">${x.accion}</a></div></article>`).join('');
  return `<div class="ph"><h2>Mi progreso</h2><p>${esc(asig()?.nombre || '')}</p></div>
  <div class="card student-progress-summary"><div class="student-ring">${ring(pr.pct, 'dk')}</div><div class="sps-copy"><h3>${pr.done} de ${pr.tot} completados</h3><p>Módulos completados y quizzes realizados.</p><div class="bar"><i style="width:${pr.pct}%"></i></div><b>${pr.pct}%</b></div></div>
  ${studentGradeCard()}
  <div class="card tw student-progress-desktop"><table><thead><tr><th>Elemento</th><th>Tipo</th><th>Estado</th><th></th></tr></thead><tbody>
  ${S.pestanas.filter(x => x.visible !== false).map(m => {
    const done = S.progreso.some(y => y.usuario === S.sesion.usuario && y.tipo === 'pestaña' && y.itemId === m.id && y.completado);
    return `<tr><td>${esc(m.titulo)}</td><td><span class="tag navy">${TIPOS[m.tipo]?.[0] || m.tipo}</span></td><td>${done ? '<span class="tag done">Completado</span>' : '<span class="tag prog">Pendiente</span>'}</td><td><a class="btn sec sm" href="#/modulo/${m.id}">Abrir</a></td></tr>`;
  }).join('')}
  ${S.examenes.filter(x => x.visible !== false).map(x => {
    const n = S.misNotas.filter(y => y.examenId === x.id);
    const mejor = n.length ? Math.max(...n.map(y => y.puntaje)) : null, tot = n.length ? Math.max(...n.map(y => y.total)) : null;
    return `<tr><td>${esc(x.titulo)}</td><td><span class="tag">Quiz</span></td><td>${mejor != null ? `<span class="tag done">${mejor}/${tot}</span>` : '<span class="tag prog">Sin intento</span>'}</td><td><a class="btn sec sm" href="#/examen/${x.id}"> ${n.length ? 'Ver estado' : 'Realizar'}</a></td></tr>`;
  }).join('')}
  </tbody></table></div>
  <div class="student-progress-mobile">${rows || '<div class="empty"><i class="fas fa-book-open"></i>Aún no hay módulos ni quizzes disponibles.</div>'}</div>`;
};

/* ---------- foro por conversaciones ---------- */
const esForo = () => (location.hash.slice(2).split('/')[0] || '') === 'foro';
function detenerForo() { if (S.chatTimer) { clearInterval(S.chatTimer); S.chatTimer = null; } }
function foroListaHtml() {
  const items = S.chat?.conversaciones || [];
  return items.map(h => `<article class="card forum-thread">
    <div class="forum-thread-head"><div><span class="tag ${h.estado === 'closed' ? 'closed' : 'open'}">${h.estado === 'closed' ? 'Finalizada' : 'Activa'}</span>
    <h3>${esc(h.titulo)}</h3><small>${esc(h.autor)} · ${fmtDT(h.fecha)}</small></div>
    <span class="tag">${h.respuestas} respuesta${h.respuestas === 1 ? '' : 's'}</span></div>
    <p class="forum-last">${esc(h.ultimoTexto || 'Sin respuestas todavía')}</p>
    <div class="forum-actions"><a class="btn sec sm" href="#/foro/${encodeURIComponent(h.id)}">Abrir conversación</a>
    ${(esStaff() || h.autorUsuario === S.sesion.usuario) ? `<button class="btn danger sm" data-act="threaddel" data-id="${esc(h.id)}"><i class="fas fa-trash"></i> Eliminar</button>` : ''}</div>
  </article>`).join('') || '<div class="empty"><i class="fas fa-comments"></i>Aún no hay conversaciones. Inicia la primera.</div>';
}
function pintarChat() {
  const caja = $('#chatlist'); if (!caja) return;
  const posts = S.chat?.mensajes || [];
  caja.innerHTML = posts.map(m => {
    const mio = m.usuario === S.sesion.usuario;
    const del = esStaff() || mio;
    return `<div class="fmsg ${mio ? 'mio' : ''}"><div class="fmh"><b>${esc(m.nombre)}</b>${m.rol !== 'estudiante' ? `<span class="badge dir">${m.rol === 'profesor' ? 'Profesor' : 'Dirección'}</span>` : ''}<small>${fmtDT(m.fecha)}</small>${del ? `<button class="ibtn xs" data-act="postdel" data-id="${esc(m.id)}" title="Eliminar respuesta"><i class="fas fa-trash"></i></button>` : ''}</div><p>${esc(m.texto)}</p></div>`;
  }).join('') || '<div class="empty" style="padding:1.6rem"><i class="fas fa-comments"></i>Esta conversación aún no tiene respuestas.</div>';
  caja.scrollTop = caja.scrollHeight;
}
function iniciarForo() {
  detenerForo();
  S.chatTimer = setInterval(async () => {
    if (!esForo() || document.hidden || !S.chat) return;
    try {
      const threadId = location.hash.slice(2).split('/')[1] || '';
      const d = await API.call('getForo', { asigId: S.asigId, threadId });
      S.chat = d;
      const list = $('#forolist'); if (list) list.innerHTML = foroListaHtml();
      pintarChat();
      const status = $('#threadstatus');
      if (status && d.actual) status.innerHTML = d.actual.estado === 'closed' ? '<span class="tag closed">Conversación finalizada</span>' : '<span class="tag open">Conversación activa</span>';
      const form = $('#postform');
      if (form && (!d.actual || d.actual.estado !== 'open' || (!esStaff() && !d.abierto))) form.remove();
    } catch { /* reintenta en el próximo ciclo */ }
  }, (C.foro && C.foro.intervaloMs) || 5000);
}
VIEW.foro = id => {
  const abierto = !!S.chat?.abierto, actual = S.chat?.actual;
  const selected = !!id && !!actual;
  const puedeCrear = esStaff() || abierto;
  return `<div class="ph"><h2>Foro de conversaciones</h2><p>${esc(asig()?.nombre || '')} · cada tema conserva su propio historial.</p>
  <div class="forum-top"><span class="tag ${abierto ? 'open' : 'closed'}">${abierto ? 'Foro abierto' : 'Foro cerrado para estudiantes'}</span>
  ${esStaff() ? `<button class="btn ${abierto ? 'warn' : 'ok'} sm" data-act="chattoggle">${abierto ? 'Cerrar nuevas participaciones' : 'Permitir nuevas participaciones'}</button>` : ''}</div></div>
  ${selected ? `<section class="card forum-detail"><div class="forum-detail-head"><button class="btn sec sm" data-act="threadback"><i class="fas fa-arrow-left"></i> Todas las conversaciones</button><span id="threadstatus"><span class="tag ${actual.estado === 'closed' ? 'closed' : 'open'}">${actual.estado === 'closed' ? 'Conversación finalizada' : 'Conversación activa'}</span></span></div>
  <h3>${esc(actual.titulo)}</h3><p class="muted">Iniciada por ${esc(actual.autor)} · ${fmtDT(actual.fecha)}</p>
  <div class="fmsgbox" id="chatlist"></div>
  ${actual.estado === 'open' && (esStaff() || abierto) ? `<form id="postform" class="finput"><div class="in"><input id="ct" maxlength="4000" required placeholder="Escribe una respuesta…" autocomplete="off"><button class="btn" type="submit"><i class="fas fa-paper-plane"></i></button></div></form>` : '<p class="notice">Esta conversación está finalizada o el foro no admite nuevas respuestas.</p>'}
  <div class="forum-actions">
  ${esStaff() && actual.estado === 'open' ? '<button class="btn warn sm" data-act="threadclose" data-id="' + esc(actual.id) + '"><i class="fas fa-check"></i> Finalizar conversación</button>' : ''}
  ${(esStaff() || actual.autorUsuario === S.sesion.usuario) ? '<button class="btn danger sm" data-act="threaddel" data-id="' + esc(actual.id) + '"><i class="fas fa-trash"></i> Eliminar conversación</button>' : ''}
  </div></section>` : `
  ${puedeCrear ? `<section class="card forum-new"><h3><i class="fas fa-plus-circle"></i> Iniciar una conversación</h3><form id="threadform"><div class="fld"><label for="threadtitle">Título o tema</label><div class="in"><input id="threadtitle" maxlength="120" required placeholder="Ej. Duda sobre los casos gramaticales"></div></div><div class="fld"><label for="threadtext">Mensaje inicial</label><div class="in"><textarea id="threadtext" rows="4" maxlength="4000" required placeholder="Explica tu pregunta o plantea el tema…"></textarea></div></div><button class="btn" type="submit"><i class="fas fa-paper-plane"></i> Publicar conversación</button></form></section>` : '<div class="notice"><i class="fas fa-lock"></i> El profesor ha cerrado temporalmente la creación de conversaciones y respuestas.</div>'}
  <div class="ph"><h3>Conversaciones anteriores y activas</h3></div><div id="forolist" class="grid gA">${foroListaHtml()}</div>`}`;
};/* ---------- acciones del estudiante ---------- */
const BIND = {};
BIND.modulo = id => {
  // Captura cualquier vía de apertura antes de que el navegador abra el archivo.
  $$('[data-study-open]').forEach(link => {
    link.addEventListener('click', () => {
      const index = link.dataset.studyOpen;
      if (index === undefined || index === '') return;
      const title = link.closest('.lesson-page,.res')?.querySelector('h3')?.textContent
        || findStudyButton(id, index)?.dataset.pageTitle
        || link.getAttribute('aria-label')
        || link.textContent.trim()
        || ('Material ' + (Number(index) + 1));
      rememberOpenedPart(id, index, title);
    }, true);
  });
  // Los HTML incrustados se consideran abiertos cuando terminaron de cargar.
  $$('iframe[data-html-src]').forEach(frame => frame.addEventListener('load', () => {
    const index = frame.dataset.studyOpen;
    if (index !== undefined) rememberOpenedPart(id, index, frame.title || ('Recurso ' + (Number(index) + 1)));
  }, { once: true }));
  $$('[data-page-complete]').forEach(button => {
    button.onclick = async () => {
      const pageIndex = Number(button.dataset.pageComplete);
      button.disabled = true;
      try {
        await API.call('setProgreso', { asigId: S.asigId, moduleId: id, pageIndex, tipo: 'pagina', completado: true });
        openedStudyParts.get(id)?.delete(String(pageIndex));
        if (!openedStudyParts.get(id)?.size) openedStudyParts.delete(id);
        toast('¡Parte completada! Tu avance quedó guardado.');
        await route();
      } catch (err) { toast(err.message); button.disabled = false; }
    };
  });
};
BIND.examen = id => {
  if (examTimer) { clearInterval(examTimer); examTimer = null; }
  const startButton = $('#startExam');
  if (startButton) {
    startButton.onclick = async () => {
      startButton.disabled = true;
      try {
        S.examenActual.sesionExamen = await API.call('iniciarIntento', { examenId: id });
        $('#view').innerHTML = VIEW.examen(id);
        BIND.examen(id);
      } catch (err) { toast(err.message); startButton.disabled = false; }
    };
    return;
  }
  const f = $('#xf'); if (!f) return;
  const timerEl = $('#examTimer');
  // Evitar depender del reloj civil del teléfono, que puede estar desajustado.
  // El servidor entrega el tiempo restante; performance.now() es monotónico.
  const remainingMs = Number(S.examenActual?.sesionExamen?.restanteMs);
  const deadline = Number.isFinite(remainingMs) && remainingMs >= 0 ? performance.now() + remainingMs : null;
  let autoSubmitting = false;
  f.addEventListener('change', e => {
    const match = /^q(\d+)_(\d+)$/.exec(e.target?.name || '');
    if (!match) return;
    const selects = Array.from(f.querySelectorAll('select[name^="q' + match[1] + '_"]'));
    const used = new Set();
    selects.forEach(select => {
      if (select.value && used.has(select.value)) select.value = '';
      if (select.value) used.add(select.value);
    });
    selects.forEach(select => Array.from(select.options).forEach(option => {
      option.disabled = !!option.value && option.value !== select.value && used.has(option.value);
    }));
  });
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const ex = await API.call('getExamen', { id });
      const respuestas = ex.preguntas.map((q, i) => {
        if (q.tipo === 'sm' || q.tipo === 'vf') { const v = f.querySelector(`input[name=q${i}]:checked`); return v ? Number(v.value) : null; }
        return f.querySelector(`[name=q${i}]`)?.value || '';
      });
      S.resExamen = await API.call('enviarIntento', { examenId: id, respuestas, autoEntregaPorTiempo: autoSubmitting });
      await loadAsigData();
      $('#view').innerHTML = VIEW.examen(id); BIND.examen(id); window.scrollTo(0, 0);
      toast(S.resExamen.pendienteRevision ? 'Parte automática corregida. Redacción pendiente de revisión.' : 'Examen calificado: ' + S.resExamen.puntaje + '/' + S.resExamen.total);
    } catch (ex2) { toast(ex2.message); btn.disabled = autoSubmitting; if (autoSubmitting && timerEl) timerEl.innerHTML = '<i class="fas fa-triangle-exclamation"></i> No se pudo confirmar la entrega automática. Contacta al profesor y no cierres esta pantalla.'; }
  };

  // Iniciar el temporizador DESPUÉS de registrar el manejador de entrega.
  // Si el plazo ya venció al renderizar (p. ej. al reabrir una sesión caducada),
  // la entrega automática no se pierde por dispararse antes de f.onsubmit.
  if (timerEl && deadline) {
    const updateTimer = () => {
      const left = Math.max(0, deadline - performance.now());
      const mins = Math.floor(left / 60000), secs = Math.floor((left % 60000) / 1000);
      if (left > 0) {
        timerEl.innerHTML = '<i class="fas fa-clock"></i> Tiempo restante: ' + mins + ':' + String(secs).padStart(2, '0');
      } else if (!autoSubmitting) {
        autoSubmitting = true;
        timerEl.innerHTML = '<i class="fas fa-hourglass-end"></i> Tiempo agotado. Enviando automáticamente tus respuestas…';
        const submit = f.querySelector('button[type=submit]');
        if (submit) submit.disabled = true;
        clearInterval(examTimer); examTimer = null;
        // Disparar el manejador directamente permite enviar también preguntas
        // sin responder, que se califican como cero al agotarse el tiempo.
        f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    };
    updateTimer();
    if (!autoSubmitting) examTimer = setInterval(updateTimer, 1000);
  }
};
BIND.foro = id => {
  pintarChat(); iniciarForo();
  const nf = $('#threadform');
  if (nf) nf.onsubmit = async e => {
    e.preventDefault();
    const titulo = $('#threadtitle').value.trim(), texto = $('#threadtext').value.trim();
    if (!titulo || !texto) return;
    const btn = nf.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const r = await API.call('crearConversacion', { asigId: S.asigId, titulo, texto });
      toast('Conversación publicada.');
      S.chat.actual = r.actual; S.chat.mensajes = r.mensajes || [];
      nav('foro/' + encodeURIComponent(r.actual.id));
    } catch (ex) { toast(ex.message); btn.disabled = false; }
  };
  const pf = $('#postform');
  if (pf) pf.onsubmit = async e => {
    e.preventDefault();
    const inp = $('#ct'), texto = inp.value.trim(); if (!texto) return;
    const btn = pf.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const r = await API.call('responderConversacion', { asigId: S.asigId, threadId: id, texto });
      S.chat.mensajes.push(r.mensaje); pintarChat(); inp.value = ''; inp.focus(); btn.disabled = false;
    } catch (ex) { toast(ex.message); btn.disabled = false; }
  };
};

/* ============================================================
   VISTAS Y ACCIONES DEL PERSONAL (profesor · dirección)
   ============================================================ */
const HINTS = {
  contenido: { l: 'Contenido', p: 'Párrafos separados por línea en blanco.\n## Título de sección\n- elemento de lista' },
  leccion: { l: 'Datos de la lección (JSON)', p: '{ "min": 45, "desc": "Descripción", "paginas": [{ "t": "Página 1", "src": "contenido/leccion1/alfabeto.html" }] }' },
  vocabulario: { l: 'Palabras', p: 'Una por línea: término | significado | dato gramatical' },
  recursos: { l: 'Recursos', p: 'Uno por línea: título | descripción | url | texto del botón' },
  enlace: { l: 'URL', p: '' }
};
function pestaToText(t) {
  if (t.tipo === 'vocabulario') { try { return (JSON.parse(t.contenido).filas || []).map(r => r.join(' | ')).join('\n'); } catch { return ''; } }
  if (t.tipo === 'recursos') { try { return (JSON.parse(t.contenido).items || []).map(r => [r.t, r.d, r.u, r.b].join(' | ')).join('\n'); } catch { return ''; } }
  if (t.tipo === 'enlace') return '';
  return t.contenido || '';
}
function textToPesta(tipo, txt) {
  if (tipo === 'vocabulario') return JSON.stringify({ filas: txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => l.split('|').map(x => x.trim())) });
  if (tipo === 'recursos') return JSON.stringify({ items: txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const p = l.split('|').map(x => x.trim()), u = p[2] || '';
    const k = /\.html?\.txt(?:$|[?#])/i.test(u) ? 'html' : /\.(?:png|jpe?g|webp|gif)(?:$|[?#])/i.test(u) ? 'image' : 'link';
    return { t: p[0] || '', d: p[1] || '', u, b: p[3] || 'Abrir', k };
  }) });
  return txt;
}
function dlgPesta(t) {
  const tipos = Object.entries(TIPOS).map(([k, [n]]) => `<option value="${k}"${t && t.tipo === k ? ' selected' : ''}>${n}</option>`).join('');
  let lessonData = { min: 45, desc: '', paginas: [{ t: 'Nueva página', src: '', contenido: '' }] };
  let lessonJSONError = '';
  if (t?.tipo === 'leccion') {
    try {
      const parsed = JSON.parse(t.contenido || '{}');
      lessonData = {
        min: Number(parsed.min) || 45,
        desc: String(parsed.desc || ''),
        paginas: Array.isArray(parsed.paginas) && parsed.paginas.length
          ? parsed.paginas.map(p => ({ t: String(p.t || ''), src: String(p.src || ''), contenido: String(p.contenido || '') }))
          : [{ t: 'Nueva página', src: '', contenido: '' }]
      };
    } catch (_) {
      lessonJSONError = 'Este módulo contiene datos que no se pudieron interpretar automáticamente. Se conserva el contenido original para que puedas copiarlo y corregirlo sin perderlo.';
    }
  }
  const lessonMode = t?.tipo === 'leccion' && !lessonJSONError;
  const d = dialog(t ? 'Editar módulo' : 'Nuevo módulo', `<form id="pf">
  <div class="fld"><label for="pt">Título del módulo</label><div class="in"><input id="pt" required maxlength="180" value="${esc(t?.titulo || '')}" placeholder="Ej. Los sustantivos griegos"></div></div>
  <div class="fld"><label for="pi">Icono (opcional)</label><div class="in"><input id="pi" value="${esc(t?.icono || 'fa-book')}" placeholder="fa-book"></div><small>Si no sabes qué poner, deja el valor predeterminado.</small></div>
  <div class="fld"><label for="pty">Tipo de módulo</label><div class="in"><select id="pty">${tipos}</select></div></div>

  <section id="pleccionbuilder" class="lesson-builder" style="display:none">
    <div class="lesson-builder-head"><div><h4><i class="fas fa-wand-magic-sparkles"></i> Editor sencillo de lección</h4><p>Completa los campos y organiza las páginas. No necesitas escribir JSON.</p></div><span class="tag navy" id="lessonpagecount">0 páginas</span></div>
    <div class="lesson-builder-meta">
      <div class="fld"><label for="lmin">Duración estimada (minutos)</label><div class="in"><input id="lmin" type="number" min="1" max="999" value="${lessonData.min}"></div></div>
      <div class="fld lesson-desc"><label for="ldesc">Descripción de la lección</label><div class="in"><textarea id="ldesc" rows="2" maxlength="1200" placeholder="Explica brevemente qué aprenderá el estudiante">${esc(lessonData.desc)}</textarea></div></div>
    </div>
    <div class="lesson-pages-editor-head"><b>Páginas de esta lección</b><span class="muted">Puedes añadir, quitar y cambiar el orden.</span></div>
    <div id="lessonpageseditor"></div>
    <button class="btn sec" type="button" id="lessonaddpage"><i class="fas fa-plus"></i> Añadir página</button>
    <div class="notice lesson-editor-tip"><i class="fas fa-lightbulb"></i> En cada página puedes escribir el contenido aquí o indicar una ruta HTML/PDF existente. El texto admite títulos con <code>##</code>, listas con <code>-</code> y párrafos normales.</div>
  </section>

  <div class="fld" id="purlfld" style="display:none"><label>URL del enlace</label><div class="in"><input id="purl" placeholder="https://…"></div></div>
  <div class="fld" id="ptxtfld"><label id="ptxtlbl">Contenido</label><div class="in"><textarea id="ptxt" rows="8" placeholder=""></textarea></div></div>
  ${lessonJSONError ? `<div class="notice">${esc(lessonJSONError)}</div>` : ''}
  <div class="fld" id="pfilesfld" style="display:none"><label>Subir archivos al repositorio del seminario</label><div class="in"><input id="pfiles" type="file" multiple accept=".html,.htm,.png,.jpg,.jpeg,.webp,.gif" style="padding:.55rem"></div><small style="color:var(--mut)">HTML e imágenes PNG, JPG, WEBP o GIF. Los archivos se publican en GitHub; en Supabase solo se guarda el enlace.</small><div id="pfilemsg" class="tag" style="margin-top:.35rem;display:inline-block"></div></div>
  <label style="display:flex;gap:.5rem;align-items:center;font-size:.9rem;margin-bottom:.6rem"><input type="checkbox" id="pv" ${!t || t.visible !== false ? 'checked' : ''}> Visible para los estudiantes</label>
  <div class="err" id="per"></div><button class="btn" type="submit"><i class="fas fa-check"></i> Guardar módulo</button></form>`);

  const pageRoot = $('#lessonpageseditor');
  const readLessonRows = () => $$('.lesson-page-edit', pageRoot).map(row => ({
    t: row.querySelector('[data-lfield="title"]').value.trim(),
    src: row.querySelector('[data-lfield="src"]').value.trim(),
    contenido: row.querySelector('[data-lfield="content"]').value.trim()
  }));
  const drawLessonRows = pages => {
    if (!pageRoot) return;
    pageRoot.innerHTML = (pages || []).map((p, i) => `
      <article class="lesson-page-edit" data-page-index="${i}">
        <div class="lesson-page-edit-top"><b><span class="lesson-page-number">${i + 1}</span> Página ${i + 1}</b>
          <div class="lesson-page-edit-actions">
            <button class="ibtn" type="button" data-lpage="up" data-index="${i}" title="Subir" ${i === 0 ? 'disabled' : ''}><i class="fas fa-arrow-up"></i></button>
            <button class="ibtn" type="button" data-lpage="down" data-index="${i}" title="Bajar" ${i === pages.length - 1 ? 'disabled' : ''}><i class="fas fa-arrow-down"></i></button>
            <button class="ibtn danger" type="button" data-lpage="remove" data-index="${i}" title="Quitar página"><i class="fas fa-trash"></i></button>
          </div>
        </div>
        <div class="fld"><label>Nombre o título de la página</label><div class="in"><input data-lfield="title" required maxlength="180" value="${esc(p.t || '')}" placeholder="Ej. Los casos gramaticales"></div></div>
        <div class="fld"><label>Contenido de la página</label><div class="in"><textarea data-lfield="content" rows="5" placeholder="Escribe aquí la explicación para los estudiantes. También puedes usar ## para un subtítulo y - para listas.">${esc(p.contenido || '')}</textarea></div></div>
        <details class="lesson-source-details"><summary>Opcional: usar una página HTML o PDF existente</summary>
          <div class="fld"><label>Archivo o enlace de video (opcional)</label><div class="in"><input data-lfield="src" value="${esc(p.src || '')}" placeholder="Pega un enlace de Google Drive, YouTube, Vimeo o una ruta HTML/PDF"></div><small>Puedes pegar un enlace para insertar un video o indicar una ruta HTML/PDF. En Drive, configura el archivo como «Cualquier persona con el enlace: lector».</small></div>
        </details>
      </article>`).join('');
    const count = $('#lessonpagecount');
    if (count) count.textContent = (pages || []).length + ((pages || []).length === 1 ? ' página' : ' páginas');
  };
  if (pageRoot) {
    drawLessonRows(lessonData.paginas);
    pageRoot.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-lpage]');
      if (!btn) return;
      const pages = readLessonRows(), i = Number(btn.dataset.index), action = btn.dataset.lpage;
      if (action === 'remove') pages.splice(i, 1);
      if (action === 'up' && i > 0) [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
      if (action === 'down' && i < pages.length - 1) [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]];
      drawLessonRows(pages);
    });
  }
  $('#lessonaddpage')?.addEventListener('click', () => {
    const pages = readLessonRows();
    pages.push({ t: 'Nueva página', src: '', contenido: '' });
    drawLessonRows(pages);
    pageRoot.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    pageRoot.lastElementChild?.querySelector('[data-lfield="title"]')?.focus();
  });

  const upd = () => {
    const ty = $('#pty').value;
    const isLesson = ty === 'leccion' && !lessonJSONError;
    $('#pleccionbuilder').style.display = isLesson ? '' : 'none';
    $('#purlfld').style.display = ty === 'enlace' ? '' : 'none';
    $('#ptxtfld').style.display = ty !== 'enlace' && !isLesson ? '' : 'none';
    $('#pfilesfld').style.display = ty === 'recursos' ? '' : 'none';
    $('#ptxtlbl').textContent = HINTS[ty].l; $('#ptxt').placeholder = HINTS[ty].p;
  };
  $('#pty').onchange = upd; upd();
  $('#ptxt').value = t ? pestaToText(t) : '';
  if (t && t.tipo === 'enlace') $('#purl').value = t.contenido || '';

  $('#pfiles').onchange = async () => {
    const input = $('#pfiles'), files = [...(input.files || [])], status = $('#pfilemsg');
    status.textContent = '';
    for (const file of files) {
      try {
        const html = /\.html?$/i.test(file.name);
        const image = /\.(png|jpe?g|webp|gif)$/i.test(file.name);
        if (!html && !image) throw new Error('Formato no permitido: ' + file.name);
        if (file.size > (html ? 1024 * 1024 : 5 * 1024 * 1024)) throw new Error('El archivo supera el tamaño permitido: ' + file.name);
        const base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.onerror = () => reject(new Error('No se pudo leer ' + file.name));
          reader.readAsDataURL(file);
        });
        const result = await API.call('uploadResource', { auth: authCod(), asigId: S.asigId, filename: file.name, mime: file.type, base64 });
        const line = [file.name.replace(/\|/g, '-'), html ? 'Página HTML' : 'Imagen', result.url, 'Abrir'].join(' | ');
        $('#ptxt').value = ($('#ptxt').value.trim() ? $('#ptxt').value.trim() + '\n' : '') + line;
        status.textContent = 'Publicado: ' + file.name;
      } catch (ex) {
        status.textContent = ex.message;
        break;
      }
    }
    input.value = '';
  };
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    try {
      const ty = $('#pty').value;
      let contenido;
      if (ty === 'enlace') contenido = $('#purl').value.trim();
      else if (ty === 'leccion' && !lessonJSONError) {
        const paginas = readLessonRows();
        if (!paginas.length) throw new Error('Añade al menos una página a la lección.');
        for (let i = 0; i < paginas.length; i++) {
          const p = paginas[i];
          if (!p.t) throw new Error('Escribe el título de la página ' + (i + 1) + '.');
          if (!p.src && !p.contenido) throw new Error('La página ' + (i + 1) + ' necesita contenido o una ruta HTML/PDF.');
          if (p.src && !isSafeLessonPath(p.src) && !/^https:\/\//i.test(p.src) && !p.contenido) {
            throw new Error('La ruta de la página ' + (i + 1) + ' no coincide con el formato permitido. Puedes dejar la ruta vacía y escribir el contenido aquí.');
          }
        }
        contenido = JSON.stringify({ min: Math.max(1, Number($('#lmin').value) || 45), desc: $('#ldesc').value.trim(), paginas });
      } else contenido = textToPesta(ty, $('#ptxt').value);
      await API.call('savePestana', { auth: authCod(), pesta: { id: t?.id, asignaturaId: S.asigId, titulo: $('#pt').value.trim(), icono: $('#pi').value.trim() || 'fa-book', tipo: ty, contenido, visible: $('#pv').checked } });
      d.close(); toast('Módulo guardado.'); await loadAsigData(); route();
    } catch (ex) { $('#per').textContent = ex.message; }
  };
}
async function dlgIBAsignatura(groupId = '') {
  try {
    if (!S.gruposIB.length) S.gruposIB = await API.call('getIBGroups', { auth: authCod() });
    if (!S.profesores.length) S.profesores = await API.call('getProfesores', { auth: authCod() });
  } catch (ex) { toast(ex.message); return; }
  if (!S.gruposIB.length) { toast('Primero crea un grupo de Institutos Bíblicos.'); return nav('ib'); }
  const groupOptions = S.gruposIB.map(g => '<option value="' + esc(g.id) + '"' + (g.id === groupId ? ' selected' : '') + '>' + esc(g.nombre) + (g.ubicacion ? ' · ' + esc(g.ubicacion) : '') + '</option>').join('');
  const teacherOptions = S.profesores.map(p => '<option value="' + esc(p.usuario) + '">' + esc(p.nombre) + '</option>').join('');
  const d = dialog('Crear asignatura del Programa IB', '<form id="ibnewf">' +
    '<div class="fld"><label>Grupo IB</label><div class="in"><select id="ibnewgroup" required>' + groupOptions + '</select></div><small>La asignatura quedará disponible en el catálogo IB y vinculada a este grupo.</small></div>' +
    '<div class="fld"><label>Nombre de la asignatura</label><div class="in"><input id="ibnewname" required maxlength="120" placeholder="Ej. Introducción al Antiguo Testamento"></div></div>' +
    '<div class="fld"><label>Descripción</label><div class="in"><textarea id="ibnewdesc" rows="3" placeholder="Breve descripción académica"></textarea></div></div>' +
    '<div class="fld"><label>Color identificador</label><div class="in"><input id="ibnewcolor" type="color" value="#14385c" style="height:2.6rem;padding:.3rem"></div></div>' +
    '<div class="fld"><label>Profesor responsable de este grupo</label><div class="in"><select id="ibnewteacher"><option value="">Sin asignar por ahora</option>' + teacherOptions + '</select></div></div>' +
    '<p class="notice">La asignatura tendrá su propio contenido. Podrás añadir módulos, exámenes, anuncios y utilizar el foro sin mezclarla con el Programa Pastoral.</p>' +
    '<div class="err" id="ibnewerr"></div><button class="btn" type="submit"><i class="fas fa-plus"></i> Crear asignatura y abrir contenido</button></form>');
  $('#ibnewf').onsubmit = async ev => {
    ev.preventDefault();
    const btn = $('#ibnewf button[type=submit]'); btn.disabled = true;
    try {
      const selectedGroup = $('#ibnewgroup').value;
      const result = await API.call('createIBSubject', {
        groupId: selectedGroup, nombre: $('#ibnewname').value.trim(),
        descripcion: $('#ibnewdesc').value.trim(), color: $('#ibnewcolor').value,
        profesorUsuario: $('#ibnewteacher').value
      });
      d.close();
      S.ibGroup = await API.call('getIBGroupDetails', { groupId: selectedGroup });
      S.gruposIB = await API.call('getIBGroups');
      await loadAsigs();
      S.asigId = result.subjectId;
      await loadAsigData();
      shell();
      nav('modulos');
      toast('Asignatura creada en ' + result.grupo + '. Ya puedes añadir módulos y demás contenido.');
    } catch (ex) {
      $('#ibnewerr').textContent = ex.message;
      btn.disabled = false;
    }
  };
}
async function dlgAsignatura() {
  if (S.programaActivo === 'ib') return dlgIBAsignatura();
  try {
    if (!S.profesores.length) S.profesores = await API.call('getProfesores', { auth: authCod() });
    if (!S.estudiantes.length) S.estudiantes = await API.call('getEstudiantes', { auth: authCod() });
  } catch { /* se cargan al enviar de nuevo */ }
  const gs = [...new Set(S.estudiantes.map(e => e.grupo))];
  const d = dialog('Nueva asignatura', `<form id="af">
  <div class="fld"><label>Nombre</label><div class="in"><input id="an" required placeholder="Ej. Hebreo Bíblico I"></div></div>
  <div class="fld"><label>Descripción</label><div class="in"><input id="ad" placeholder="Breve resumen de la asignatura"></div></div>
  <div class="fld"><label>Color del banner</label><div class="in"><input id="ac" type="color" value="${C.tema.navy}" style="height:2.6rem;padding:.3rem"></div></div>
  <div class="fld"><label>Profesor</label><div class="in"><select id="ap"><option value="">Sin asignar (por ahora)</option><option value="__nuevo__">Nuevo profesor…</option>${S.profesores.map(pr => `<option value="${esc(pr.usuario)}">${esc(pr.nombre)} · ${esc(pr.usuario)}</option>`).join('')}</select></div></div>
  <div id="apn" style="display:none"><div class="fld"><label>Nombre del nuevo profesor</label><div class="in"><input id="apnn" placeholder="Ej. Prof. Juan Pérez"></div></div>
  <div class="fld"><label>Correo (opcional, para enviarle las credenciales)</label><div class="in"><input id="apne" type="email" placeholder="profesor@correo.com"></div></div></div>
  <div class="fld"><label>Matricular grupos completos</label><div class="chklist" id="ags">${gs.map(g => `<label><input type="checkbox" value="${esc(g)}"> ${esc(g)}</label>`).join('') || '<p style="color:var(--mut);padding:.4rem">Aún no hay grupos en la base de estudiantes.</p>'}</div></div>
  <p style="color:var(--mut);font-size:.84rem;margin:0">El profesor recibirá sus credenciales si es nuevo y podrá montar la asignatura desde su cuenta.</p>
  <div class="err" id="aer"></div><button class="btn" type="submit"><i class="fas fa-plus"></i> Crear asignatura</button></form>`);
  $('#ap').onchange = () => $('#apn').style.display = $('#ap').value === '__nuevo__' ? '' : 'none';
  $('#af').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await API.call('saveAsignatura', { auth: authCod(), asig: {
        nombre: $('#an').value.trim(), descripcion: $('#ad').value.trim(), color: $('#ac').value,
        profesorUsuario: $('#ap').value,
        profesorNuevo: { nombre: $('#apnn')?.value.trim() || '', email: $('#apne')?.value.trim() || '' },
        grupos: $$('#ags input:checked').map(i => i.value)
      } });
      d.close(); await loadAsigs(); shell(); nav('asignaturas');
      if (r.credenciales) dlgCredenciales(r.credenciales); else toast('Asignatura creada.');
    } catch (ex) { $('#aer').textContent = ex.message; }
  };
}
async function dlgMatricularGrupo() {
  if (!S.estudiantes.length) S.estudiantes = await API.call('getCandidatosMatricula', { auth: authCod(), asigId: S.asigId });
  const gs = [...new Set(S.estudiantes.map(e => e.grupo))];
  const d = dialog('Añadir un grupo completo', `<form id="gf"><div class="fld"><label>Grupo</label><div class="in"><select id="gg">${gs.map(g => `<option>${esc(g)}</option>`).join('')}</select></div></div>
  <p style="color:var(--mut);font-size:.86rem">Se añadirán todos los estudiantes de ese grupo que aún no estén matriculados.</p>
  <div class="err" id="ger"></div><button class="btn" type="submit"><i class="fas fa-users"></i> Añadir grupo</button></form>`);
  $('#gf').onsubmit = async e => {
    e.preventDefault();
    try { const r = await API.call('matricularGrupo', { auth: authCod(), asigId: S.asigId, grupo: $('#gg').value }); d.close(); toast(r.n + ' estudiante(s) añadidos.'); await loadAsigData(); route(); }
    catch (ex) { $('#ger').textContent = ex.message; }
  };
}
async function dlgDesmatricularGrupo() {
  if (!esDir()) throw new Error("Solo rectoría, decanato, secretaría o Tecnología pueden retirar grupos completos.");
  const grupos = [...new Set(S.matriculados.map(m => m.grupo).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'es'));
  if (!grupos.length) return toast("No hay grupos matriculados en esta asignatura.");
  const counts = Object.fromEntries(grupos.map(g => [g, S.matriculados.filter(m => m.grupo === g).length]));
  const d = dialog('Retirar un grupo completo', `<form id="rgf">
    <div class="fld"><label for="rgg">Grupo matriculado</label><div class="in"><select id="rgg" required>${grupos.map(g => `<option value="${esc(g)}">${esc(g)} · ${counts[g]} estudiante(s)</option>`).join('')}</select></div></div>
    <div class="notice" style="margin:.6rem 0"><i class="fas fa-info-circle"></i> Se retirarán de la matrícula todos los estudiantes del grupo elegido en esta asignatura. Sus cuentas y sus registros de progreso y calificaciones no se eliminarán.</div>
    <div class="err" id="rger"></div>
    <button class="btn warn" type="submit"><i class="fas fa-user-minus"></i> Retirar grupo seleccionado</button>
  </form>`);
  $('#rgf').onsubmit = async e => {
    e.preventDefault();
    const grupo = $('#rgg').value;
    const cantidad = counts[grupo] || 0;
    if (!confirm('¿Retirar a los ' + cantidad + ' estudiante(s) del grupo «' + grupo + '» de esta asignatura? Sus cuentas y calificaciones se conservarán. Esta acción no se puede deshacer.')) return;
    try {
      const r = await API.call('desmatricularGrupo', { auth: authCod(), asigId: S.asigId, grupo });
      d.close();
      toast((r.eliminados || 0) + ' estudiante(s) del grupo ' + grupo + ' retirados de la matrícula.');
      await loadAsigData();
      route();
    } catch (ex) { $('#rger').textContent = ex.message; }
  };
}
async function dlgMatricularAlumnos() {
  if (!S.estudiantes.length) S.estudiantes = await API.call('getCandidatosMatricula', { auth: authCod(), asigId: S.asigId });
  const ya = new Set(S.matriculados.map(m => m.usuario));
  const libres = S.estudiantes.filter(e => !ya.has(e.usuario));
  const d = dialog('Añadir alumnos individualmente', `<input class="fld" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:.6rem .8rem;font:inherit" id="msq" placeholder="Buscar por nombre o grupo…">
  <form id="mf"><div class="chklist" id="mlist">${[...new Set(libres.map(e => e.grupo))].map(g => `<div class="gh">${esc(g)}</div>` + libres.filter(e => e.grupo === g).map(e => `<label><input type="checkbox" value="${esc(e.usuario)}" data-b="${esc(norm(e.nombre + ' ' + e.grupo))}"> ${esc(e.nombre)} ${e.estado !== 'Activo' ? '<span class="badge off">Inactivo</span>' : ''}</label>`).join('')).join('') || '<p style="color:var(--mut);padding:.6rem">Todos los estudiantes ya están matriculados.</p>'}</div>
  <div class="err" id="mer"></div><button class="btn" type="submit"><i class="fas fa-user-plus"></i> Añadir seleccionados</button></form>`);
  $('#msq').oninput = () => { const q = norm($('#msq').value); $$('#mlist label').forEach(l => l.style.display = !q || norm(l.querySelector('input').dataset.b).includes(q) ? '' : 'none'); $$('#mlist .gh').forEach(h => h.style.display = q ? 'none' : ''); };
  $('#mf').onsubmit = async e => {
    e.preventDefault();
    try {
      const us = $$('#mlist input:checked').map(i => i.value);
      if (!us.length) return $('#mer').textContent = 'Marca al menos un estudiante.';
      const r = await API.call('matricular', { auth: authCod(), asigId: S.asigId, usuarios: us });
      d.close(); toast(r.n + ' estudiante(s) añadidos.'); await loadAsigData(); route();
    } catch (ex) { $('#mer').textContent = ex.message; }
  };
}

/* ----- dirección: profesores, credenciales e importación ----- */
async function dlgAsignarProfesor(asigId) {
  const a = S.asigs.find(x => x.id === asigId);
  try { if (!S.profesores.length) S.profesores = await API.call('getProfesores', { auth: authCod() }); } catch { /* reintenta al enviar */ }
  const d = dialog('Asignar profesor', `<form id="apf">
  <p style="color:var(--mut);font-size:.88rem;margin:0">Asignatura: <b>${esc(a?.nombre || '')}</b></p>
  <div class="fld"><label>Profesor</label><div class="in"><select id="apu"><option value="">— Elegir profesor —</option>${S.profesores.map(pr => `<option value="${esc(pr.usuario)}"${a && a.profesor === pr.usuario ? ' selected' : ''}>${esc(pr.nombre)} · ${esc(pr.usuario)}</option>`).join('')}<option value="__nuevo__">Nuevo profesor…</option></select></div></div>
  <div id="apn2" style="display:none"><div class="fld"><label>Nombre del nuevo profesor</label><div class="in"><input id="apn2n" placeholder="Ej. Prof. Juan Pérez"></div></div>
  <div class="fld"><label>Correo (opcional, para enviarle las credenciales)</label><div class="in"><input id="apn2e" type="email" placeholder="profesor@correo.com"></div></div></div>
  <p style="color:var(--mut);font-size:.84rem;margin:0">Si eliges «Nuevo profesor», se crearán su usuario y contraseña automáticamente para que entre a montar la asignatura.</p>
  <div class="err" id="aper"></div><button class="btn" type="submit"><i class="fas fa-user-check"></i> Asignar profesor</button></form>`);
  $('#apu').onchange = () => $('#apn2').style.display = $('#apu').value === '__nuevo__' ? '' : 'none';
  $('#apf').onsubmit = async e => {
    e.preventDefault();
    try {
      const nuevo = $('#apu').value === '__nuevo__';
      if (!nuevo && !$('#apu').value) return $('#aper').textContent = 'Elige un profesor o crea uno nuevo.';
      const r = await API.call('setProfesorAsignatura', { auth: authCod(), asigId, modo: nuevo ? 'nuevo' : 'existente', usuario: $('#apu').value, nombre: $('#apn2n')?.value.trim() || '', email: $('#apn2e')?.value.trim() || '' });
      d.close(); await loadAsigs(); route();
      if (r.credenciales) dlgCredenciales(r.credenciales); else toast('Profesor asignado.');
    } catch (ex) { $('#aper').textContent = ex.message; }
  };
}
function dlgProfesorNuevo() {
  const d = dialog('Añadir profesor', `<form id="pnf">
  <div class="fld"><label>Nombre completo</label><div class="in"><input id="pnn" required placeholder="Ej. Prof. Juan Pérez"></div></div>
  <div class="fld"><label>Correo (opcional, para enviarle las credenciales)</label><div class="in"><input id="pne" type="email" placeholder="profesor@correo.com"></div></div>
  <p style="color:var(--mut);font-size:.84rem;margin:0">Se generarán automáticamente su usuario y contraseña. Podrás copiarlos al cerrar.</p>
  <div class="err" id="pner"></div><button class="btn" type="submit"><i class="fas fa-user-plus"></i> Crear cuenta de profesor</button></form>`);
  $('#pnf').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await API.call('saveProfesor', { auth: authCod(), prof: { nombre: $('#pnn').value.trim(), email: $('#pne').value.trim() } });
      d.close(); toast('Profesor creado.'); dlgCredenciales(r.credenciales); route();
    } catch (ex) { $('#pner').textContent = ex.message; }
  };
}
function dlgCuentaCredenciales(c) {
  const esCodigo = !!c.codigo, valor = c.codigo || c.clave || '', tipo = esCodigo ? 'Código de acceso' : 'Nueva contraseña';
  dialog('Credenciales actualizadas', `<p>Se generó una nueva credencial para <b>${esc(c.nombre)}</b>.</p>
  <div class="credbox"><div><span>Cuenta</span><b class="mono">${esc(c.usuario)}</b></div><div><span>${tipo}</span><b class="mono">${esc(valor)}</b></div><div><span>Rol</span><b>${esc(c.rolNombre || c.rol || '')}</b></div></div>
  <button class="btn" id="staffcopy"><i class="fas fa-copy"></i> Copiar credenciales</button>
  <p style="color:var(--mut);font-size:.8rem">Esta credencial solo se muestra ahora. Entrégala directamente a la persona.</p>`);
  $('#staffcopy').onclick = async () => { const txt = 'Cuenta: ' + c.usuario + '\n' + tipo + ': ' + valor; try { await navigator.clipboard.writeText(txt); toast('Credenciales copiadas.'); } catch { const t = document.createElement('textarea'); t.value = txt; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('Credenciales copiadas.'); } };
}
function dlgCredenciales(c) {
  const d = dialog('Credenciales del profesor', `<p style="margin:0">Entrégale estas credenciales a <b>${esc(c.nombre)}</b> para que entre a la plataforma como <b>Profesor</b>:</p>
  <div class="credbox">
    <div><span>Usuario</span><b class="mono">${esc(c.usuario)}</b></div>
    <div><span>Contraseña</span><b class="mono">${esc(c.clave)}</b></div>
    ${c.email ? `<div><span>Correo</span><b>${esc(c.email)}</b></div>` : ''}
  </div>
  <div style="display:flex;gap:.6rem;flex-wrap:wrap">
    <button class="btn" id="ccopy"><i class="fas fa-copy"></i> Copiar credenciales</button>
    <button class="btn sec" id="cwmsg"><i class="fas fa-envelope"></i> Copiar mensaje de bienvenida</button>
  </div>
  <p style="color:var(--mut);font-size:.8rem;margin:0">La contraseña solo se muestra ahora. Cópiala antes de cerrar; después puedes generar otra con «Nueva clave».</p>`);
  const copiar = async txt => {
    try { await navigator.clipboard.writeText(txt); toast('Copiado al portapapeles.'); }
    catch { const t = document.createElement('textarea'); t.value = txt; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('Copiado al portapapeles.'); }
  };
  $('#ccopy').onclick = () => copiar(`Usuario: ${c.usuario}\nContraseña: ${c.clave}`);
  $('#cwmsg').onclick = () => copiar(`¡Bienvenido(a) a la ${C.app}!\n\nEntra como PROFESOR con:\nUsuario: ${c.usuario}\nContraseña: ${c.clave}\n\nDesde tu asignatura podrás montar los módulos, exámenes, anuncios y abrir el foro de dudas.`);
}
function dlgImportar() {
  const d = dialog('Importar lista de estudiantes', `<form id="imf">
  <p style="color:var(--mut);font-size:.86rem;margin:0">Pega aquí tu lista, una persona por línea. Formato: <code>Nombre, Grupo, Usuario, Contraseña, Estado</code>. También acepta punto y coma o tabulaciones (copiado directo desde Google Sheets).</p>
  <div class="fld"><div class="in"><textarea id="imt" rows="9" placeholder="José Pérez, 1.er año, jose.perez, abc12345, Activo"></textarea></div></div>
  <div class="err" id="imer"></div><button class="btn" type="submit"><i class="fas fa-file-import"></i> Importar</button></form>`);
  $('#imf').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await API.call('importarEstudiantes', { auth: authCod(), texto: $('#imt').value });
      d.close(); toast(`Importación lista: ${r.nuevos} nuevos, ${r.actualizados} actualizados.`); route();
    } catch (ex) { $('#imer').textContent = ex.message; }
  };
}

/* ---------- vistas del personal ---------- */
VIEW.asignaturas = () => {
  const dir = esDir();
  return `<div class="ph"><h2>${dir ? (S.programaActivo === 'ib' ? 'Asignaturas del Programa IB' : 'Todas las asignaturas') : 'Mis asignaturas'}</h2><p>${dir ? (S.programaActivo === 'ib' ? 'Crea asignaturas para los grupos IB o abre una existente para administrar sus módulos, evaluaciones, anuncios y foro.' : 'Crea asignaturas, asigna profesores con sus credenciales y entra a cualquiera de ellas.') : 'La dirección te asigna las asignaturas; aquí las montas y modificas con total libertad.'}</p></div>
  ${dir ? `<div class="rowtools"><button class="btn" data-act="newasig"><i class="fas fa-plus"></i> ${S.programaActivo === 'ib' ? 'Nueva asignatura IB' : 'Nueva asignatura'}</button><button class="btn sec" data-act="profnew"><i class="fas fa-user-plus"></i> Añadir profesor</button></div>` : ''}
  <div class="grid gA">${S.asigs.map(a => `<article class="card asigcard" style="border-top:5px solid ${esc(a.color || '#14385c')}">
    <h3>${esc(a.nombre)}</h3>
    <p style="color:var(--mut);font-size:.88rem">${esc(a.descripcion || '')}</p>
    <p style="font-size:.82rem;color:var(--mut);margin-bottom:.8rem"><i class="fas fa-chalkboard-user"></i> ${a.profesorNombre ? esc(a.profesorNombre) : '<span class="badge off">Sin profesor asignado</span>'}</p>
    <div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-top:auto">
      <button class="btn sm" data-act="asigopen" data-id="${a.id}"><i class="fas fa-arrow-right"></i> Abrir asignatura</button>
      ${dir ? `<button class="btn sec sm" data-act="asigprof" data-id="${a.id}"><i class="fas fa-user-check"></i> ${a.profesorNombre ? 'Cambiar profesor' : 'Asignar profesor'}</button>` : ''}
      ${dir ? `<button class="ibtn" data-act="asigdel2" data-id="${a.id}" title="Eliminar asignatura"><i class="fas fa-trash"></i></button>` : ''}
    </div></article>`).join('')}
  ${dir ? `<button class="card" style="border:2px dashed var(--line);background:none;display:grid;place-items:center;min-height:170px;gap:.4rem;cursor:pointer" data-act="newasig"><i class="fas fa-plus" style="font-size:1.6rem;color:var(--navy)"></i><b style="color:var(--navy)">Nueva asignatura</b></button>` : ''}
  </div>
  ${esProf() && !S.asigs.length ? '<div class="empty" style="margin-top:1.1rem"><i class="fas fa-chalkboard-user"></i>Aún no tienes asignaturas asignadas. La dirección creará tu asignatura y te hará llegar tus credenciales de acceso.</div>' : ''}`;
};
VIEW.resumen = () => {
  const a = asig(); if (!a) return '<div class="notice">Selecciona una asignatura.</div>';
  const pm = progresoMedio();
  return `<div class="banner" style="background:linear-gradient(120deg,${esc(a.color || '#14385c')},#245a8f)"><div class="grow"><h2>${esc(a.nombre)}</h2><p>${esc(a.descripcion || '')}</p>
  <button class="btn sm gold" data-act="npesta"><i class="fas fa-layer-group"></i> Nuevo módulo</button><button class="btn sm" style="background:rgba(255,255,255,.15)" data-act="matgrupo"><i class="fas fa-users"></i> Matricular grupo</button><button class="btn sm" style="background:rgba(255,255,255,.15)" data-act="xnew"><i class="fas fa-clipboard-check"></i> Nuevo examen</button><button class="btn sm" style="background:rgba(255,255,255,.15)" data-act="nanuncio"><i class="fas fa-bullhorn"></i> Nuevo anuncio</button><button class="btn sm" style="background:rgba(255,255,255,.15)" data-act="navforo"><i class="fas fa-comments"></i> Foro de dudas</button></div></div>${ring(pm)}</div>
  <div class="grid g4" style="margin-bottom:1.2rem">
  <div class="card stat"><i class="fas fa-user-graduate"></i><div><b>${S.matriculados.length}</b><span>Estudiantes matriculados</span></div></div>
  <div class="card stat"><i class="fas fa-layer-group"></i><div><b>${S.pestanas.length}</b><span>Módulos</span></div></div>
  <div class="card stat"><i class="fas fa-clipboard-check"></i><div><b>${S.examenes.length}</b><span>Exámenes</span></div></div>
  <div class="card stat"><i class="fas fa-bullhorn"></i><div><b>${S.anuncios.length}</b><span>Anuncios</span></div></div></div>
  <div class="grid g2"><div class="card"><h3><i class="fas fa-chart-line"></i> Progreso medio del grupo</h3><p style="color:var(--mut);font-size:.88rem;margin-bottom:.7rem">Módulos completados y quizzes realizados.</p><div class="bar" style="height:12px"><i style="width:${pm}%"></i></div><p style="margin-top:.5rem"><b>${pm}%</b> de media · ${S.matriculados.length} estudiantes</p></div>
  <div class="card"><h3><i class="fas fa-clock-rotate-left"></i> Actividad reciente</h3><ul class="list">${S.progreso.slice(-6).reverse().map(g => `<li><i class="fas ${g.tipo === 'examen' ? 'fa-clipboard-check' : 'fa-circle-check'}"></i><div>${esc(g.nombre || g.usuario)}<small>${g.tipo === 'examen' ? 'Realizó un quiz' : 'Completó un módulo'} · ${fmtDT(g.fecha)}</small></div></li>`).join('') || '<li><i class="fas fa-circle-info"></i><div>Sin actividad aún</div></li>'}</ul></div></div>`;
};
VIEW.gestionModulos = () => `<div class="ph"><h2>Módulos y pestañas</h2><p>Crea, ordena, publica y revisa el contenido de ${esc(asig()?.nombre || 'la asignatura')}.</p></div>
<div class="rowtools"><button class="btn" data-act="npesta"><i class="fas fa-plus"></i> Nuevo módulo</button><span class="tag navy">${S.pestanas.length} módulos</span></div>
${S.pestanas.map((m, i) => `<div class="mrow"><span style="width:40px;height:40px;border-radius:10px;background:var(--navy-l);color:var(--navy);display:grid;place-items:center;flex:none"><i class="fas ${esc(m.icono || 'fa-book')}"></i></span>
<div class="grow"><b>${esc(m.titulo)}</b><small>${TIPOS[m.tipo]?.[0] || m.tipo} · posición ${i + 1}</small></div>
<span class="badge ${m.visible !== false ? '' : 'off'}">${m.visible !== false ? 'Visible' : 'Oculto'}</span>
<span class="acts"><a class="btn sec sm" href="#/modulo/${encodeURIComponent(m.id)}" title="Ver como estudiante"><i class="fas fa-eye"></i> Vista previa</a>
<button class="ibtn" data-act="pmup" data-id="${m.id}" title="Subir"><i class="fas fa-chevron-up"></i></button>
<button class="ibtn" data-act="pmdown" data-id="${m.id}" title="Bajar"><i class="fas fa-chevron-down"></i></button>
<button class="ibtn" data-act="pmvis" data-id="${m.id}" title="Mostrar u ocultar"><i class="fas ${m.visible !== false ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
<button class="ibtn" data-act="pmedit" data-id="${m.id}" title="Editar"><i class="fas fa-pen"></i></button>
<button class="ibtn" data-act="pmdel" data-id="${m.id}" title="Eliminar"><i class="fas fa-trash"></i></button></span></div>`).join('') || '<div class="empty"><i class="fas fa-layer-group"></i>Todavía no hay módulos. Crea el primero.</div>'}`;
VIEW.gestionExamenes = () => `<div class="ph"><h2>Exámenes</h2><p>Quizzes de selección múltiple (y verdadero/falso) con corrección automática.</p></div>
<div class="rowtools"><button class="btn" data-act="xnew"><i class="fas fa-plus"></i> Nuevo examen</button><span class="tag navy">${S.examenes.length} exámenes</span></div>
${S.examenes.map(x => `<div class="mrow"><span style="width:40px;height:40px;border-radius:10px;background:var(--navy-l);color:var(--navy);display:grid;place-items:center;flex:none"><i class="fas fa-clipboard-check"></i></span>
<div class="grow"><b>${esc(x.titulo)}</b><small>${esc(x.descripcion || '')} · ${x.nPreg || 0} preguntas</small></div>
<span class="badge ${x.visible !== false ? '' : 'off'}">${x.visible !== false ? 'Visible' : 'Oculto'}</span>
<span class="acts"><a class="btn sec sm" href="#/resultados/${x.id}"><i class="fas fa-chart-simple"></i> Resultados</a>
<a class="btn sec sm" href="#/examen-editar/${x.id}"><i class="fas fa-pen"></i> Editar</a>
<button class="ibtn" data-act="xvis" data-id="${x.id}" title="Mostrar u ocultar"><i class="fas ${x.visible !== false ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
<button class="ibtn" data-act="xdel" data-id="${x.id}" title="Eliminar"><i class="fas fa-trash"></i></button></span></div>`).join('') || '<div class="empty"><i class="fas fa-clipboard-check"></i>Todavía no hay exámenes.</div>'}`;
VIEW['examen-editar'] = () => {
  const e = S.editExam;
  return `<div class="ph"><h2>Editor de examen</h2><p>${esc(asig()?.nombre || '')}</p></div>
  <form id="ef"><div class="card" style="margin-bottom:1.1rem">
  <div class="fld"><label>Título del examen</label><div class="in"><input id="et" required value="${esc(e.titulo || '')}"></div></div>
  <div class="fld"><label>Descripción</label><div class="in"><input id="ed" value="${esc(e.descripcion || '')}"></div></div>
  <div class="g2" style="gap:.8rem;margin:.8rem 0">
    <div class="fld"><label for="etime">Tiempo límite (minutos)</label><div class="in"><input id="etime" type="number" min="1" max="1440" step="1" placeholder="Vacío = sin límite" value="${e.tiempoLimiteMinutos ?? ''}"></div><small>Deja el campo vacío para no establecer límite.</small></div>
    <div class="fld"><label>Intentos</label><label style="display:flex;gap:.5rem;align-items:center;font-size:.9rem;padding:.65rem 0"><input type="checkbox" id="eretake" ${e.permitirReintento === true ? 'checked' : ''}> Permitir realizar nuevos intentos</label><small>Desactivado por defecto: una sola entrega por estudiante.</small></div>
  </div>
  <label style="display:flex;gap:.5rem;align-items:center;font-size:.9rem"><input type="checkbox" id="ev" ${e.visible !== false ? 'checked' : ''}> Visible para los estudiantes</label></div>
  <h3 style="margin-bottom:.7rem">Preguntas (${S.editQs.length})</h3><div id="qlist"></div>
  <div class="rowtools"><button class="btn sec" type="button" data-act="qadd"><i class="fas fa-plus"></i> Añadir pregunta</button>
  <button class="btn" type="submit"><i class="fas fa-check"></i> Guardar examen</button>
  <a class="btn sec" href="#/examenes">Cancelar</a></div></form>`;
};
function qcardHtml(q, i) {
  const type = ['sm','vf','red'].includes(q.tipo) ? q.tipo : 'red', meta = q.metadata || {};
  const ops = type === 'vf' ? ['Verdadero','Falso'] : (q.opciones || ['','','','']);
  let detail = '', promptHtml = esc(q.texto || '');
  if (type === 'sm' || type === 'vf') detail = `<div class="opts">${ops.map((o,k)=>`<div><input type="radio" name="c${i}" data-f="correcta" value="${k}" ${q.correcta===k?'checked':''}><input type="text" data-oi="${k}" data-f="opt" value="${esc(o)}" placeholder="Opción ${k+1}" ${type==='vf'?'disabled':''}></div>`).join('')}</div><small>Selecciona la respuesta correcta.</small>`;
  else detail = `<div class="fld"><label>Orientación / criterios para el profesor</label><textarea data-f="rubric" rows="3">${esc(meta.rubric||'')}</textarea><small>La respuesta del estudiante será evaluada manualmente.</small></div>`;
  return `<div class="qcard" data-qi="${i}"><div class="qh"><b>Pregunta ${i+1}</b><span class="grow"></span>${i>0?'<button type="button" class="ibtn" data-act="qup"><i class="fas fa-chevron-up"></i></button>':''}${i<S.editQs.length-1?'<button type="button" class="ibtn" data-act="qdown"><i class="fas fa-chevron-down"></i></button>':''}<button type="button" class="ibtn" data-act="qdel"><i class="fas fa-trash"></i></button></div>
  <div style="display:flex;gap:.6rem;flex-wrap:wrap"><select data-f="tipo" style="max-width:260px"><option value="sm" ${type==='sm'?'selected':''}>Selección múltiple · automática</option><option value="vf" ${type==='vf'?'selected':''}>Verdadero o falso · automática</option><option value="red" ${type==='red'?'selected':''}>Redacción · revisión del profesor</option></select><input type="number" data-f="puntos" min="0.25" max="100" step="0.25" style="max-width:120px" value="${q.puntos||2}" title="Puntos"></div>
  <textarea data-f="texto" rows="2" placeholder="Enunciado de la pregunta">${esc(q.texto||'')}</textarea>${detail}</div>`;
}
function renderQs() { const el = $('#qlist'); if (el) el.innerHTML = S.editQs.map(qcardHtml).join(''); }
VIEW.resultados = id => {
  const x = S.examenes.find(e => e.id === id); if (!x) return '<div class="notice">Examen no encontrado.</div>';
  const map = {};
  (S.resIntentos || []).forEach(i => {
    const o = map[i.usuario] || (map[i.usuario] = { nombre: i.nombre, n: 0, mejor: null, total: null, ultimo: null });
    o.n++; if (o.mejor == null || i.puntaje > o.mejor) { o.mejor = i.puntaje; o.total = i.total; } o.ultimo = i.fecha;
  });
  (S.matriculados || []).forEach(m => { if (!map[m.usuario]) map[m.usuario] = { nombre: m.nombre, n: 0, mejor: null, total: null, ultimo: null }; });
  const filas = Object.entries(map).sort((a, b) => a[1].nombre.localeCompare(b[1].nombre));
  const pendientes = S.resIntentos.filter(i => i.estadoRevision === 'pending');
  return `<div class="ph"><h2>Resultados · ${esc(x.titulo)}</h2><p>${S.resIntentos.length} intentos registrados por ${filas.length} estudiantes · ${pendientes.length} pendientes de revisión.</p></div>
  <div class="rowtools"><a class="btn sec sm" href="#/examenes"><i class="fas fa-arrow-left"></i> Exámenes</a><button class="btn sm" data-act="csvres" data-id="${x.id}"><i class="fas fa-file-csv"></i> Exportar CSV</button></div>
  ${pendientes.length ? `<div class="card" style="margin-bottom:1rem"><h3>Respuestas pendientes de revisión</h3>${pendientes.map(i=>`<div class="mrow"><div class="grow"><b>${esc(i.nombre)}</b><small>${fmtDT(i.fecha)} · ${i.puntaje}/${i.total} puntos automáticos</small></div><a class="btn sm" href="#/revision/${i.id}">Revisar respuestas</a></div>`).join('')}</div>` : ''}
  <div class="card tw"><table><thead><tr><th>Estudiante</th><th>Grupo</th><th>Intentos</th><th>Mejor nota</th><th>Último intento</th></tr></thead><tbody>
  ${filas.map(([u, o]) => { const m = S.matriculados.find(m2 => m2.usuario === u); return `<tr><td><b>${esc(o.nombre)}</b></td><td>${esc(m?.grupo || '')}</td><td>${o.n || '—'}</td><td>${o.mejor != null ? `${o.mejor}/${o.total}` : '—'}</td><td>${o.ultimo ? fmtDT(o.ultimo) : '—'}</td></tr>`; }).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut)">Sin matriculados.</td></tr>'}
  </tbody></table></div>`;
};
VIEW.revision = () => {
  const d = S.reviewAttempt; if (!d?.intento) return '<div class="notice">Intento no encontrado.</div>';
  const a = d.intento;
  return `<div class="ph"><h2>Revisión del examen</h2><p>${esc(a.nombre)} · ${fmtDT(a.fecha)}</p></div>
  <form id="reviewform"><div class="card"><h3>Calificación automática: ${a.puntaje}/${a.total}</h3>
  ${d.preguntas.filter(q=>q.tipo === 'red').map(q=>{const ans=a.respuestas.find(x=>x.preguntaId===q.id);return `<section class="q"><h4>${esc(q.texto)} <span class="pts">· máximo ${q.puntos}</span></h4><div class="notice answer-submission" style="white-space:pre-wrap">${esc(ans?.respuesta||'Sin respuesta')}</div>${q.metadata?.rubric?`<p><b>Criterios:</b> ${esc(q.metadata.rubric)}</p>`:''}<label>Puntos otorgados</label><input type="number" name="score_${q.id}" min="0" max="${q.puntos}" step="0.25" value="0" required></section>`}).join('')}
  <div class="fld"><label>Observaciones para el estudiante</label><textarea id="reviewcomment" rows="4"></textarea></div>
  <button class="btn" type="submit">Guardar calificación final</button> <a class="btn sec" href="#/resultados/${a.examenId}">Volver a resultados</a></div></form>`;
};
VIEW.gestionAnuncios = lista => `<div class="ph"><h2>Anuncios</h2><p>Publica avisos para los estudiantes de ${esc(asig()?.nombre || 'la asignatura')}.</p></div>
<div class="card" style="margin-bottom:1.2rem"><form id="af2"><input type="hidden" id="aid">
<div class="g2" style="gap:.8rem"><div class="fld"><label>Título</label><div class="in"><input id="at" required></div></div>
<div class="fld"><label>Etiqueta</label><div class="in"><input id="ag" placeholder="Bienvenida, Fechas, Importante…"></div></div></div>
<div class="fld"><label>Texto</label><div class="in"><textarea id="ab" rows="4" required></textarea></div></div>
<label style="display:flex;gap:.5rem;align-items:center;font-size:.9rem;margin-bottom:.8rem"><input type="checkbox" id="ap"> Fijar arriba</label>
<div class="rowtools" style="margin-bottom:0"><button class="btn" type="submit" id="abtn"><i class="fas fa-bullhorn"></i> Publicar anuncio</button><button class="btn sec" type="button" id="acan" style="display:none" data-act="acancel">Cancelar edición</button></div></form></div>
${lista || '<div class="empty"><i class="fas fa-bullhorn"></i>No hay anuncios todavía.</div>'}`;
function selectorGruposIB(groups, selectedId, selectId, label) {
  if (S.programaActivo !== 'ib') return '';
  const list = groups || [];
  const canChoose = list.length > 1 && !esIBDirector();
  if (!canChoose) {
    const selected = list.find(g => g.id === selectedId);
    return '<span class="tag navy">' + esc(selected?.nombre || list[0]?.nombre || 'Sin grupos asignados') + '</span>';
  }
  const allLabel = esDir() && !esIBDirector() ? 'Todos los grupos' : 'Todos mis grupos';
  return '<div class="fld" style="max-width:360px"><label for="' + selectId + '">' + label + '</label><div class="in"><select id="' + selectId + '"><option value="">' + allLabel + '</option>' + list.map(g => '<option value="' + esc(g.id) + '"' + (g.id === selectedId ? ' selected' : '') + '>' + esc(g.nombre) + '</option>').join('') + '</select></div></div>';
}
VIEW.matrizProgreso = () => {
  const ms = S.pestanas, xs = S.examenes;
  const ibGroups = S.programaActivo === 'ib' ? (S.ibProgressGroups || []) : [];
  const selectedGroup = ibGroups.find(g => g.id === S.progresoGroupId);
  const groupControl = selectorGruposIB(ibGroups, S.progresoGroupId, 'ibprogressgroup', 'Mostrar progreso del grupo');
  const notas = {};
  (S.intentosAsig || []).forEach(i => { const o = notas[i.usuario] || (notas[i.usuario] = {}); if (o[i.examenId] == null || i.puntaje > o[i.examenId]) o[i.examenId] = i.puntaje; });
  const alumnos = [...S.matriculados].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.nombre.localeCompare(b.nombre));
  const detalleMovil = alumnos.map(m => {
    const pr = progresoDe(m.usuario);
    const modulos = ms.map(mm => {
      const ok = moduleIsDone(m.usuario,mm);
      return `<div class="progress-item"><span class="pi-icon"><i class="fas ${esc(mm.icono || 'fa-book')}"></i></span><span class="pi-name">${esc(mm.titulo)}</span><span class="pi-state ${ok ? 'is-done' : 'is-pending'}">${ok ? '<i class="fas fa-check"></i> Hecho' : 'Pendiente'}</span></div>`;
    }).join('');
    const examenes = xs.map(x => {
      const v = notas[m.usuario]?.[x.id];
      return `<div class="progress-item"><span class="pi-icon"><i class="fas fa-clipboard-check"></i></span><span class="pi-name">${esc(x.titulo)}</span><span class="pi-state ${v != null ? 'is-done' : 'is-pending'}">${v != null ? esc(v + ' pts') : 'Pendiente'}</span></div>`;
    }).join('');
    return `<article class="progress-student"><div class="ps-head"><div class="ps-person"><span class="ps-avatar">${esc(inicial(m.nombre))}</span><div><b>${esc(m.nombre)}</b><small>${esc(m.grupo || 'Sin grupo')}</small></div></div><div class="ps-percent"><b>${pr.pct}%</b><small>${pr.done} de ${pr.tot}</small></div></div><div class="bar ps-bar"><i style="width:${pr.pct}%"></i></div><div class="ps-details">${modulos || ''}${examenes || ''}${!ms.length && !xs.length ? '<p class="muted">Todavía no hay módulos ni exámenes.</p>' : ''}</div></article>`;
  }).join('');
  return `<div class="ph"><h2>Progreso del grupo</h2><p>${esc(asig()?.nombre || '')} · ${S.matriculados.length} estudiantes${S.programaActivo === 'ib' ? ' · ' + esc(selectedGroup?.nombre || 'Todos los grupos asignados') : ''}</p></div>
  <div class="rowtools" style="align-items:end;justify-content:space-between">${groupControl}</div>
  <div class="progress-summary"><div><span>Estudiantes</span><b>${S.matriculados.length}</b></div><div><span>Módulos</span><b>${ms.length}</b></div><div><span>Exámenes</span><b>${xs.length}</b></div></div>
  <div class="rowtools"><button class="btn sm" data-act="csvmx"><i class="fas fa-file-excel"></i> Exportar Excel</button><button class="btn sec sm" data-act="progressreport"><i class="fas fa-file-lines"></i> Generar informe de progreso</button></div>
  <div class="card tw progress-desktop"><table class="mx"><thead><tr><th>Estudiante</th>${ms.map(m => `<th title="${esc(m.titulo)}"><i class="fas ${esc(m.icono || 'fa-book')}"></i> ${esc(m.titulo.length > 12 ? m.titulo.slice(0, 11) + '…' : m.titulo)}</th>`).join('')}${xs.map(x => `<th title="${esc(x.titulo)}"><i class="fas fa-clipboard-check"></i> ${esc(x.titulo.length > 12 ? x.titulo.slice(0, 11) + '…' : x.titulo)}</th>`).join('')}<th>Total</th></tr></thead><tbody>
  ${alumnos.map(m => {
    const pr = progresoDe(m.usuario);
    return `<tr><td><b>${esc(m.nombre)}</b><small style="display:block;color:var(--mut)">${esc(m.grupo)}</small></td>
    ${ms.map(mm => `<td>${S.progreso.some(y => y.usuario === m.usuario && y.tipo === 'pestaña' && y.itemId === mm.id && y.completado) ? '<i class="fas fa-circle-check ck"></i>' : '<i class="fas fa-circle nc"></i>'}</td>`).join('')}
    ${xs.map(x => { const v = notas[m.usuario]?.[x.id]; return `<td>${v != null ? v + ' pts' : '<i class="fas fa-circle nc"></i>'}</td>`; }).join('')}
    <td style="min-width:110px"><b>${pr.pct}%</b><div class="bar"><i style="width:${pr.pct}%"></i></div></td></tr>`;
  }).join('') || '<tr><td colspan="99" style="text-align:center;color:var(--mut)">Sin matriculados.</td></tr>'}
  </tbody></table></div>
  <div class="progress-mobile">${detalleMovil || '<div class="empty"><i class="fas fa-users"></i>No hay estudiantes matriculados.</div>'}</div>`;
};
VIEW.estudiantes = () => { const ibGroups = S.programaActivo === 'ib' ? (S.ibStudentsGroups || []) : []; const selected = ibGroups.find(g => g.id === S.studentsGroupId); const groupControl = selectorGruposIB(ibGroups, S.studentsGroupId, 'ibstudentsgroup', 'Mostrar estudiantes del grupo'); const puedeEditar = rol() !== 'rector'; return `<div class="ph"><h2>Estudiantes de la asignatura</h2><p>${esc(asig()?.nombre || '')} · ${S.matriculados.length} matriculados${S.programaActivo === 'ib' ? ' · ' + esc(selected?.nombre || (S.studentsGroupId ? '' : 'Todos los grupos autorizados')) : ''}</p></div>
<div class="rowtools" style="align-items:end;justify-content:space-between">${groupControl}</div>
<div class="rowtools">${puedeEditar ? `<button class="btn" data-act="matgrupo"><i class="fas fa-users"></i> Añadir grupo completo</button><button class="btn sec" data-act="matalum"><i class="fas fa-user-plus"></i> Añadir alumnos</button>${esDir() ? '<button class="btn warn" data-act="desmatgrupo"><i class="fas fa-user-minus"></i> Retirar grupo completo</button>' : ''}` : '<span class="tag">Consulta de estudiantes · edición restringida</span>'}
${esDir() ? '<a class="btn sec" href="#/base"><i class="fas fa-database"></i> Base general de estudiantes</a>' : ''}</div>
<div class="card tw"><table><thead><tr><th>Estudiante</th><th>Grupo</th><th>Usuario</th><th>Estado</th><th></th></tr></thead><tbody>
${[...S.matriculados].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.nombre.localeCompare(b.nombre)).map(m => `<tr><td><b>${esc(m.nombre)}</b></td><td>${esc(m.grupo)}</td><td class="mono">${esc(m.usuario)}</td><td><span class="badge ${m.estado === 'Activo' ? '' : 'off'}">${esc(m.estado)}</span></td><td>${esTecnologia() ? `<button class="btn sec sm" data-act="reset-progress" data-user="${esc(m.usuario)}" title="Borrar progreso y calificaciones"><i class="fas fa-eraser"></i> Borrar progreso</button>` : esDir() && puedeEditar ? `<button class="btn sec sm" data-act="quitar" data-user="${esc(m.usuario)}"><i class="fas fa-user-minus"></i> Quitar</button>` : '<span class="tag">Solo consulta</span>'}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut);padding:1.4rem">Nadie matriculado aún.</td></tr>'}
</tbody></table></div>`; };
VIEW.ajustes = () => { const a = asig(); return `<div class="ph"><h2>Ajustes de la asignatura</h2><p>Personaliza el nombre, la descripción y el color.</p></div>
<form id="ajf"><div class="card" style="margin-bottom:1.1rem">
<div class="fld"><label>Nombre</label><div class="in"><input id="ajn" required value="${esc(a?.nombre || '')}"></div></div>
<div class="fld"><label>Descripción</label><div class="in"><input id="ajd" value="${esc(a?.descripcion || '')}"></div></div>
<div class="fld"><label>Color</label><div class="in"><input id="ajc" type="color" value="${esc(a?.color || '#14385c')}" style="height:2.6rem;padding:.3rem"></div></div>
<button class="btn" type="submit"><i class="fas fa-check"></i> Guardar cambios</button></div></form>
${esDir() ? `<div class="card" style="margin-bottom:1.1rem"><h3><i class="fas fa-chalkboard-user"></i> Profesor de la asignatura</h3><p style="color:var(--mut);font-size:.88rem;margin-bottom:.8rem">Profesor actual: <b>${esc(a?.profesorNombre || '— sin asignar —')}</b>. Puedes asignar otro; si es nuevo, se generan sus credenciales para que entre a montar la asignatura.</p>
<button class="btn sec" data-act="asigprof" data-id="${esc(a?.id || '')}"><i class="fas fa-user-check"></i> Asignar o cambiar profesor</button></div>` : ''}
${esDir() ? `<div class="card"><h3 style="color:var(--flame)">Zona de riesgo</h3><p style="color:var(--mut);font-size:.88rem;margin-bottom:.8rem">Eliminar la asignatura borra también sus módulos, exámenes, notas, progreso y anuncios.</p>
<button class="btn warn" data-act="asigdel"><i class="fas fa-trash"></i> Eliminar asignatura</button></div>` : ''}`; };
VIEW.aprobaciones = () => {
  if (!esTecnologia()) return '<div class="notice">Acceso restringido.</div>';
  const pending = (S.deletionRequests || []).filter(x => x.status === 'pending');
  return '<div class="ph"><h2>Autorización de eliminaciones</h2><p>Las asignaturas permanecen intactas hasta que apruebes una solicitud.</p></div><div class="stack">' +
    (pending.map(x => '<article class="card"><h3>' + esc(x.subjectName) + '</h3><p>Solicitada por ' + esc(x.requestedBy) + ' · ' + fmtDT(x.createdAt) + '</p>' + (x.reason ? '<p>' + esc(x.reason) + '</p>' : '') + '<div class="rowtools"><button class="btn" data-act="approveDeletion" data-id="' + x.id + '">Autorizar eliminación</button><button class="btn sec" data-act="rejectDeletion" data-id="' + x.id + '">Rechazar</button></div></article>').join('') || '<div class="empty">No hay solicitudes pendientes.</div>') + '</div>';
};
VIEW.direccion = () => {
  const r = S.resumen || {};
  return `<div class="ph"><h2>Panel de dirección</h2><p>${labelRol(rol())} · acceso total: asignaturas, profesores, grupos y base de estudiantes.</p></div>
  <div class="grid g4" style="margin-bottom:1.2rem">
  <div class="card stat"><i class="fas fa-users"></i><div><b>${r.totales?.estudiantes ?? '—'}</b><span>Estudiantes</span></div></div>
  <div class="card stat"><i class="fas fa-user-check"></i><div><b>${r.totales?.activos ?? '—'}</b><span>Activos</span></div></div>
  <div class="card stat"><i class="fas fa-chalkboard-user"></i><div><b>${r.totales?.profesores ?? (S.profesores?.length ?? '—')}</b><span>Profesores</span></div></div>
  <div class="card stat"><i class="fas fa-graduation-cap"></i><div><b>${r.totales?.asignaturas ?? '—'}</b><span>Asignaturas</span></div></div></div>
  <div class="rowtools"><a class="btn" href="#/base"><i class="fas fa-database"></i> Base de datos de estudiantes</a>
  <button class="btn sec" data-act="profnew"><i class="fas fa-user-plus"></i> Añadir profesor</button>
  <button class="btn gold" data-act="newasig"><i class="fas fa-plus"></i> Nueva asignatura</button></div>
  <div class="grid g2">
  <div class="card tw"><h3><i class="fas fa-chalkboard-user"></i> Profesores</h3><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Estado</th><th></th></tr></thead><tbody>
  ${(S.profesores || []).map(pr => `<tr><td><b>${esc(pr.nombre)}</b>${pr.email ? `<small style="display:block;color:var(--mut)">${esc(pr.email)}</small>` : ''}</td><td class="mono">${esc(pr.usuario)}</td><td><span class="badge ${pr.estado === 'Activo' ? '' : 'off'}">${esc(pr.estado)}</span></td><td style="white-space:nowrap"><button class="ibtn" data-act="profreset" data-user="${esc(pr.usuario)}" title="Generar nueva clave"><i class="fas fa-key"></i></button><button class="ibtn" data-act="profdel" data-user="${esc(pr.usuario)}" title="Eliminar"><i class="fas fa-trash"></i></button></td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--mut)">Sin profesores aún. Usa «Añadir profesor».</td></tr>'}</tbody></table></div>
  <div class="card tw"><h3><i class="fas fa-graduation-cap"></i> Asignaturas</h3><table><thead><tr><th>Asignatura</th><th>Profesor</th><th>Alumnos</th><th>Progreso</th><th></th></tr></thead><tbody>
  ${(r.asignaturas || []).map(a => `<tr><td><b>${esc(a.nombre)}</b></td><td>${a.profesorNombre ? esc(a.profesorNombre) : '<span class="badge off">Sin asignar</span>'}</td><td>${a.estudiantes}</td><td style="min-width:90px"><div class="bar"><i style="width:${a.progresoMedio || 0}%"></i></div><small>${a.progresoMedio || 0}%</small></td><td style="white-space:nowrap"><button class="btn sec sm" data-act="asigopen" data-id="${a.id}">Abrir</button> <button class="btn sec sm" data-act="asigprof" data-id="${a.id}" title="Asignar profesor"><i class="fas fa-user-check"></i></button></td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut)">Aún no hay asignaturas.</td></tr>'}</tbody></table></div></div>
  <div class="card tw" style="margin-top:1.1rem"><h3><i class="fas fa-sitemap"></i> Grupos</h3><table><thead><tr><th>Grupo</th><th>Total</th><th>Activos</th><th>Inactivos</th></tr></thead><tbody>
  ${(r.grupos || []).map(g => `<tr><td>${esc(g.grupo)}</td><td><b>${g.total}</b></td><td>${g.activos}</td><td>${g.inactivos || '—'}</td></tr>`).join('')}</tbody></table></div>`;
};
VIEW.cuentas = () => {
  if (!esTecnologia()) return '<div class="notice">Acceso restringido.</div>';
  const rows = S.cuentasPersonal || [], total = rows.length, profesores = rows.filter(x => x.rol === 'profesor').length;
  return `<div class="ph"><h2>Gestión de cuentas</h2><p>Administración de profesores y personal institucional. Puedes restablecer credenciales sin conocer la contraseña anterior.</p></div>
  <div class="grid g3" style="margin-bottom:1rem"><div class="card stat"><i class="fas fa-users-gear"></i><div><b>${total}</b><span>Cuentas de personal</span></div></div><div class="card stat"><i class="fas fa-chalkboard-user"></i><div><b>${profesores}</b><span>Profesores</span></div></div><div class="card stat"><i class="fas fa-building-user"></i><div><b>${total-profesores}</b><span>Dirección y administración</span></div></div></div>
  <div class="rowtools"><div class="fld" style="margin:0;min-width:min(100%,260px)"><div class="in"><input id="staffSearch" type="search" placeholder="Buscar por nombre, usuario o rol…"></div></div><div class="fld" style="margin:0"><div class="in"><select id="staffRole"><option value="">Todos los roles</option><option value="profesor">Profesores</option><option value="rector">Rectoría</option><option value="decano">Decanato</option><option value="secretaria">Secretaría</option><option value="tecnologia">Tecnología</option></select></div></div></div>
  <div class="card tw"><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Estado</th><th>Credenciales</th></tr></thead><tbody>
  ${rows.map(x => `<tr data-staff-row data-search="${esc(norm(x.nombre+' '+x.usuario+' '+x.rolNombre))}" data-role="${esc(x.rol)}"><td><b>${esc(x.nombre)}</b>${x.email ? `<small style="display:block;color:var(--mut)">${esc(x.email)}</small>` : ''}</td><td class="mono">${esc(x.usuario)}</td><td>${esc(x.rolNombre)}</td><td><span class="badge ${x.estado === 'Activo' ? '' : 'off'}">${esc(x.estado)}</span></td><td><button class="btn sec sm" data-act="staffreset" data-user="${esc(x.usuario)}" ${x.usuario === S.sesion.usuario ? 'disabled title="No puedes restablecer tu propia clave desde esta sesión"' : ''}><i class="fas fa-key"></i> Nueva clave</button></td></tr>`).join('') || '<tr><td colspan="5">No hay cuentas de personal.</td></tr>'}
  </tbody></table></div><p class="hint" style="margin-top:.8rem">Las contraseñas existentes nunca se muestran. Al restablecer una credencial, se cerrarán las sesiones anteriores de esa cuenta.</p>`;
};
VIEW.base = () => {
 S.grupos=[...new Set(S.estudiantes.map(e=>e.grupo).filter(Boolean))];
 const puedeEditar=rol()!=='rector';
 const tabs='<div class="tabs base-tabs"><button type="button" class="'+(S.baseTab!=='expedientes'?'on':'')+'" data-act="basetab" data-tab="base"><i class="fas fa-users"></i> Base de estudiantes</button><button type="button" class="'+(S.baseTab==='expedientes'?'on':'')+'" data-act="basetab" data-tab="expedientes"><i class="fas fa-folder-open"></i> Expedientes</button></div>';
 if(S.baseTab==='expedientes'){
  const ib=S.programaActivo==='ib';
  const q=norm(S.expedienteSearch||'');
  const filtered=[...S.estudiantes].filter(e=>!q||norm([e.nombre,e.usuario,e.grupo,e.campoMisionero,e.areaLiderazgo,e.telefono,e.correoPersonal].join(' ')).includes(q)).sort((a,b)=>(a.nombre||'').localeCompare(b.nombre||''));
  return `<div class="ph"><h2>Expedientes de estudiantes</h2><p>Información de contacto, familia y ${ib?'área de liderazgo':'servicio misionero'} · ${S.estudiantes.length} expedientes.</p></div>${tabs}
  <div class="rowtools"><div class="fld" style="margin:0;flex:1 1 260px"><input id="expSearch" type="search" autocomplete="off" value="${esc(S.expedienteSearch||'')}" placeholder="Buscar por nombre, grupo o ${ib?'área de liderazgo':'campo misionero'}…"></div>${puedeEditar?'<button class="btn" data-act="bulkgroup"><i class="fas fa-people-arrows-left-right"></i> Pasar un grupo de año</button>':''}</div>
  <div class="expediente-grid">${filtered.map(e=>`<article class="card expediente-card" data-exp="${esc(norm([e.nombre,e.usuario,e.grupo,e.campoMisionero,e.areaLiderazgo,e.telefono,e.correoPersonal].join(' ')))}"><div class="exp-head"><div class="av">${esc(inicial(e.nombre))}</div><div><h3>${esc(e.nombre)}</h3><p>${esc(e.grupo||'Sin grupo')} · <span class="mono">${esc(e.usuario)}</span></p></div></div>
  <div class="exp-section"><b><i class="fas fa-address-card"></i> Contacto</b><p>${e.telefono?'<i class="fas fa-phone"></i> '+esc(e.telefono):'Teléfono no registrado'}</p><p>${e.correoPersonal?'<i class="fas fa-envelope"></i> '+esc(e.correoPersonal):'Correo personal no registrado'}</p></div>
  ${ib?`<div class="exp-section"><b><i class="fas fa-compass"></i> Área de liderazgo</b><p><strong>${esc(e.areaLiderazgo||'Área pendiente de registrar')}</strong></p></div>`:`<div class="exp-section"><b><i class="fas fa-globe-americas"></i> Campo misionero</b><p><strong>${esc(e.campoMisionero||'Campo pendiente de registrar')}</strong></p><p>Llegada: ${e.fechaLlegadaCampo?esc(new Date(e.fechaLlegadaCampo+'T12:00:00').toLocaleDateString('es',{month:'long',year:'numeric'})):'Fecha pendiente de registrar'}</p><span class="exp-duration">${esc(tiempoEnCampo(e.fechaLlegadaCampo))} en el campo</span></div>`}
  <div class="exp-section"><b><i class="fas fa-house-user"></i> Familia</b><p>Cónyuge: ${esc(e.nombreEsposa||'No registrado')}</p><p>Hijos: ${esc(e.nombresHijos||'No registrados')}</p></div>
  <div class="exp-actions">${puedeEditar?`<button class="btn sm" data-act="studentprofile" data-user="${esc(e.usuario)}"><i class="fas fa-pen"></i> Editar expediente</button>`:'<span class="tag">Solo consulta</span>'}<button class="btn ghost sm" data-act="grouphistory" data-user="${esc(e.usuario)}"><i class="fas fa-clock-rotate-left"></i> Historial de grupo</button></div></article>`).join('')||'<div class="empty">No hay expedientes que coincidan con la búsqueda.</div>'}</div>`;
 }
 return `<div class="ph"><h2>Base de datos de estudiantes</h2><p>${S.estudiantes.length} registros · gestión centralizada de cuentas y matrículas.</p></div>${tabs}
 <div class="rowtools">${puedeEditar?'<button class="btn" data-act="badd"><i class="fas fa-user-plus"></i> Añadir estudiante</button><button class="btn sec" data-act="bimp"><i class="fas fa-file-import"></i> Importar lista (pegar)</button>':'<span class="tag">Solo consulta · edición restringida</span>'}
 <div class="fld" style="margin:0"><div class="in"><input id="bsq" placeholder="Buscar…"></div></div><div class="fld" style="margin:0"><div class="in"><select id="bgr"><option value="">Todos los grupos</option>${S.grupos.map(g=>`<option>${esc(g)}</option>`).join('')}</select></div></div></div>
 <div class="card tw"><table id="btab"><thead><tr><th>Nombre</th><th>Grupo</th><th>Usuario</th><th>Estado</th>${puedeEditar?'<th>Acciones</th>':''}</tr></thead><tbody>
 ${[...S.estudiantes].sort((a,b)=>(a.grupo||'').localeCompare(b.grupo||'')||(a.nombre||'').localeCompare(b.nombre||'')).map(e=>`<tr data-b="${esc(norm(e.nombre+' '+e.grupo+' '+e.usuario))}" data-g="${esc(e.grupo)}"><td><b>${esc(e.nombre)}</b></td><td>${esc(e.grupo)}</td><td class="mono">${esc(e.usuario)}</td><td><span class="badge ${e.estado==='Activo'?'':'off'}">${esc(e.estado)}</span></td>${puedeEditar?`<td style="white-space:nowrap"><button class="ibtn" data-act="btoggle" data-id="${e.id}" title="Activar/Desactivar"><i class="fas fa-power-off"></i></button><button class="ibtn" data-act="bedit" data-id="${e.id}" title="Editar"><i class="fas fa-pen"></i></button><button class="ibtn" data-act="bdel" data-id="${e.id}" title="Eliminar"><i class="fas fa-trash"></i></button></td>`:''}</tr>`).join('')}
 </tbody></table></div>`;
};

BIND.cuentas = () => {
  const search = $('#staffSearch'), role = $('#staffRole');
  const filter = () => { const q = norm(search?.value || ''), r = role?.value || ''; document.querySelectorAll('[data-staff-row]').forEach(row => { row.hidden = !(row.dataset.search.includes(q) && (!r || row.dataset.role === r)); }); };
  search?.addEventListener('input', filter); role?.addEventListener('change', filter);
};
/* ---------- diálogos de la base de estudiantes ---------- */
function dlgExpediente(e){
 const ib=S.programaActivo==='ib';
 const month=e.fechaLlegadaCampo?String(e.fechaLlegadaCampo).slice(0,7):'';
 const d=dialog('Expediente de '+esc(e.nombre),`<form id="studentProfileForm"><div class="notice">Los datos de contacto y familia son opcionales. ${ib?'Registra el área de liderazgo en la que sirve o se desarrolla el seminarista.':'El tiempo misionero se calcula desde el mes y año de llegada al campo.'}</div>
 <h4>Información de contacto</h4><div class="grid g2"><div class="fld"><label>Teléfono</label><input id="spPhone" type="tel" maxlength="40" value="${esc(e.telefono||'')}" placeholder="+53…"></div><div class="fld"><label>Correo electrónico personal</label><input id="spEmail" type="email" maxlength="160" value="${esc(e.correoPersonal||'')}" placeholder="correo@ejemplo.com"></div></div>
 ${ib?`<h4>Área de liderazgo</h4><div class="fld"><label>Área de liderazgo</label><input id="spLeadership" maxlength="180" value="${esc(e.areaLiderazgo||'')}" placeholder="Ej. Pastoral, enseñanza, evangelismo, administración…"></div>`:`<h4>Servicio misionero</h4><div class="notice">Todos los seminaristas realizan trabajo misionero. Registra dónde sirven y desde cuándo están en ese campo.</div>
 <div class="fld"><label>Nombre del campo misionero</label><input id="spField" maxlength="180" value="${esc(e.campoMisionero||'')}" placeholder="Nombre de la iglesia, comunidad o campo misionero"></div>
 <div class="fld"><label>Fecha de llegada al campo (mes y año)</label><input id="spStart" type="month" value="${esc(month)}"></div><p class="hint">El tiempo se calcula a partir de la fecha registrada. Si no conoces la fecha, déjala vacía.</p>`}
 <h4>Información familiar</h4><div class="fld"><label>Nombre del cónyuge</label><input id="spSpouse" maxlength="160" value="${esc(e.nombreEsposa||'')}" placeholder="Nombre completo"></div>
 <div class="fld"><label>Nombres de los hijos</label><textarea id="spChildren" rows="3" maxlength="1200" placeholder="Un nombre por línea">${esc(e.nombresHijos||'')}</textarea></div>
 <div class="err" id="spErr"></div><button class="btn" type="submit"><i class="fas fa-save"></i> Guardar expediente</button></form>`);

 $('#studentProfileForm').onsubmit=async ev=>{ev.preventDefault();const btn=$('#studentProfileForm button[type=submit]');btn.disabled=true;try{
  const profile={id:e.id,nombre:e.nombre,usuario:e.usuario,grupo:e.grupo,estado:e.estado,telefono:$('#spPhone').value.trim(),correoPersonal:$('#spEmail').value.trim(),nombreEsposa:$('#spSpouse').value.trim(),nombresHijos:$('#spChildren').value.trim()};
  if(ib)profile.areaLiderazgo=$('#spLeadership').value.trim();
  else {profile.esMisionero=true;profile.campoMisionero=$('#spField').value.trim();profile.fechaLlegadaCampo=$('#spStart').value;}
  await API.call('saveEstudiante',{auth:authCod(),est:profile});
  d.close();S.estudiantes=await API.call('getEstudiantes',{auth:authCod(),programCode:S.programaActivo});route();toast('Expediente actualizado.');
 }catch(ex){$('#spErr').textContent=ex.message;btn.disabled=false;}};
}
function dlgCambioGrupoGrupal(){
 const ib=S.programaActivo==='ib';
 const groups=ib?(S.gruposIB||[]):[...new Set(S.estudiantes.map(x=>x.grupo).filter(Boolean))].map(nombre=>({id:nombre,nombre}));
 const options=groups.map(g=>{const total=S.estudiantes.filter(s=>s.grupo===g.nombre).length;return `<option value="${esc(g.id)}">${esc(g.nombre)} · ${total} seminarista(s)</option>`;}).join('');
 const targets=groups.map(g=>`<option value="${esc(g.id)}">${esc(g.nombre)}</option>`).join('');
 const d=dialog('Promover un grupo completo',`<form id="bulkGroupForm"><div class="notice">Se trasladarán todos los seminaristas del grupo de origen. Se conservarán calificaciones, exámenes, progreso y matrículas; el movimiento quedará registrado en cada expediente.</div>
 <div class="fld"><label>Grupo de origen</label><select id="bulkSource" required><option value="">Selecciona el grupo</option>${options}</select></div>
 <div class="fld"><label>Nuevo grupo / año</label>${ib?`<select id="bulkTarget" required><option value="">Selecciona el destino</option>${targets}</select>`:`<input id="bulkTarget" list="bulkTargetOptions" required maxlength="100" placeholder="Ej. 3.er año"><datalist id="bulkTargetOptions">${targets}</datalist>`}</div>
 <p id="bulkGroupCount" class="hint">Selecciona el grupo de origen.</p><div class="err" id="bulkGroupErr"></div><button class="btn" type="submit"><i class="fas fa-people-arrows-left-right"></i> Promover grupo completo</button></form>`);
 $('#bulkSource').onchange=()=>{const g=groups.find(x=>x.id===$('#bulkSource').value);$('#bulkGroupCount').textContent=g?`Se trasladarán ${S.estudiantes.filter(s=>s.grupo===g.nombre).length} seminarista(s) de «${g.nombre}».`:'Selecciona el grupo de origen.';};
 $('#bulkGroupForm').onsubmit=async ev=>{ev.preventDefault();const source=groups.find(g=>g.id===$('#bulkSource').value);const chosen=$('#bulkTarget').value.trim();const target=ib?groups.find(g=>g.id===chosen):null;const targetName=ib?target?.nombre:chosen;if(!source||!targetName)return;if((ib&&source.id===target?.id)||(!ib&&source.nombre===targetName)){$('#bulkGroupErr').textContent='El grupo de origen y destino deben ser distintos.';return;}
 const total=S.estudiantes.filter(s=>s.grupo===source.nombre).length;if(!total){$('#bulkGroupErr').textContent='El grupo no tiene seminaristas.';return;}if(!confirm(`¿Promover a los ${total} seminarista(s) de «${source.nombre}» a «${targetName}»?`))return;
 const btn=$('#bulkGroupForm button[type=submit]');btn.disabled=true;try{const result=await API.call('changeStudentGroupBulk',{programCode:S.programaActivo,sourceGroup:source.nombre,sourceGroupId:ib?source.id:'',nuevoGrupo:targetName,groupId:ib?target.id:''});d.close();S.estudiantes=await API.call('getEstudiantes',{auth:authCod(),programCode:S.programaActivo});route();toast(`Promoción completada: ${result.movidos} seminarista(s).`);}catch(ex){$('#bulkGroupErr').textContent=ex.message;btn.disabled=false;}};
}
async function dlgHistorialGrupo(e){
 try{const history=await API.call('getStudentGroupHistory',{usuario:e.usuario});const rows=history.map(h=>`<tr><td>${esc(h.anterior||'Sin grupo')}</td><td>${esc(h.nuevo)}</td><td>${esc(fmtD(h.fecha))}</td><td>${esc(h.responsable||'')}</td></tr>`).join('');dialog('Historial de grupo · '+esc(e.nombre),`<div class="card tw"><table><thead><tr><th>Grupo anterior</th><th>Grupo nuevo</th><th>Fecha</th><th>Registrado por</th></tr></thead><tbody>${rows||'<tr><td colspan="4">No hay cambios de grupo registrados.</td></tr>'}</tbody></table></div>`);}catch(ex){toast(ex.message);}
}

function dlgEstudiante(e) {
  const gs = [...new Set(S.estudiantes.map(x => x.grupo))];
  const d = dialog(e ? 'Editar estudiante' : 'Añadir estudiante', `<form id="ef2">
  <div class="fld"><label>Nombre completo</label><div class="in"><input id="en" required value="${esc(e?.nombre || '')}"></div></div>
  <div class="fld"><label>Grupo</label><div class="in"><input id="eg" list="gls" required ${e ? "disabled" : ""} value="${esc(e?.grupo || '')}" placeholder="Ej. 1.er año"><datalist id="gls">${gs.map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>${e ? '<small class="muted">Para cambiar de año, utiliza Expedientes → Cambiar grupo/año. Así se registra el historial y se actualizan las matrículas.</small>' : ''}</div>
  <div class="fld"><label>Usuario</label><div class="in"><input id="eu" required autocapitalize="none" value="${esc(e?.usuario || '')}"></div></div>
  <div class="fld"><label>Contraseña</label><div class="in"><input id="ep" required value="${esc(e?.clave || '')}"></div></div>
  <div class="fld"><label>Estado</label><div class="in"><select id="es"><option${e?.estado !== 'Inactivo' ? ' selected' : ''}>Activo</option><option${e?.estado === 'Inactivo' ? ' selected' : ''}>Inactivo</option></select></div></div>
  <div class="err" id="eer"></div><button class="btn" type="submit"><i class="fas fa-check"></i> Guardar</button></form>`);
  $('#ef2').onsubmit = async ev => {
    ev.preventDefault();
    try {
      await API.call('saveEstudiante', { auth: authCod(), est: { id: e?.id, nombre: $('#en').value.trim(), grupo: $('#eg').value.trim(), usuario: $('#eu').value.trim(), clave: $('#ep').value.trim(), estado: $('#es').value } });
      d.close(); toast('Estudiante guardado.'); route();
    } catch (ex) { $('#eer').textContent = ex.message; }
  };
}

/* ---------- acciones globales ---------- */
document.addEventListener('click', async e => {
  if (e.target.closest('#dlg a[href^="#/"]')) $('#dlg').close();
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, id = t.dataset.id;
  const reroute = async () => { await loadAsigData(); route(); };
  if (a === 'gradebookretry') { t.disabled = true; try { await route(); } finally { t.disabled = false; } return; }
  try {

    if (a === 'gradeitemnew' || a === 'gradeitemedit') {
      const current=(S.gradebook?.items||[]).find(x=>x.id===id);
      const exams=S.examenes||[];
      const d=dialog(current?'Editar evaluación':'Añadir evaluación',
      '<form id="gradeItemForm"><div class="fld"><label>Nombre de la evaluación</label><input id="giTitle" required maxlength="120" value="'+esc(current?.titulo||'')+'" placeholder="Ej. Participación en clase"></div>'+
      '<div class="fld"><label>Origen</label><select id="giKind"><option value="manual" '+(current?.tipo!=='exam'?'selected':'')+'>Nota manual del profesor</option><option value="exam" '+(current?.tipo==='exam'?'selected':'')+'>Un examen específico (automático)</option><option value="exam_group" '+(current?.tipo==='exam_group'?'selected':'')+'>Todos los exámenes agrupados (promedio automático)</option></select></div>'+
      '<div class="fld" id="giExamWrap"><label>Examen asociado</label><select id="giExam">'+exams.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===current?.examenId?'selected':'')+'>'+esc(x.titulo)+'</option>').join('')+'</select></div>'+
      '<div class="grid g2"><div class="fld"><label>Escala máxima</label><input id="giMax" type="number" min=".01" max="10000" step=".01" value="'+(current?.maximo??100)+'" required></div><div class="fld"><label>Peso en el curso (puntos de 100)</label><input id="giWeight" type="number" min="0" max="100" step=".01" value="'+(current?.peso??0)+'" required></div></div>'+
      '<div class="fld"><label>Conversión</label><select id="giMode"><option value="weighted" '+(current?.modo!=='direct'?'selected':'')+'>Ponderada (nota / escala × peso)</option><option value="direct" '+(current?.modo==='direct'?'selected':'')+'>Directa (la nota ya son puntos del curso)</option></select></div>'+
      '<div class="notice" id="giPreview">Ejemplo: una nota de 100 con peso 25 aporta 25 puntos al curso.</div><div class="err" id="giErr"></div><button class="btn" type="submit">Guardar evaluación</button></form>');
      const update=()=>{const kind=$('#giKind').value;$('#giExamWrap').style.display=kind==='exam'?'':'none';$('#giMax').disabled=kind!=='manual';$('#giMode').disabled=kind!=='manual';if(kind!=='manual'){$('#giMax').value=100;$('#giMode').value='weighted';}$('#giPreview').textContent=$('#giMode').value==='direct'?'La nota introducida se suma directamente como puntos del curso.':'La conversión será: nota obtenida ÷ '+$('#giMax').value+' × '+$('#giWeight').value+' = puntos aportados.';};
      ['giKind','giMax','giWeight','giMode'].forEach(x=>$('#'+x).addEventListener('change',update));update();
      $('#gradeItemForm').onsubmit=async ev=>{ev.preventDefault();const btn=$('#gradeItemForm button[type=submit]');btn.disabled=true;try{
        await API.call('saveGradeItem',{asigId:S.asigId,item:{id:current?.id||'',asigId:S.asigId,titulo:$('#giTitle').value.trim(),tipo:$('#giKind').value,examenId:$('#giKind').value==='exam'?$('#giExam').value:'',maximo:$('#giKind').value==='manual'?Number($('#giMax').value):100,peso:Number($('#giWeight').value),modo:$('#giMode').value}});
        d.close();S.gradebook=await API.call('getGradebook',{asigId:S.asigId,programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):(S.evalGroupName||'')});await route();toast('Evaluación guardada.');
      }catch(ex){$('#giErr').textContent=ex.message;btn.disabled=false;}};
      return;
    }
    if (a === 'gradeitemdelete') {
      if(!confirm('¿Quitar esta evaluación del promedio? Los registros de notas manuales asociados se eliminarán.'))return;
      await API.call('deleteGradeItem',{id});S.gradebook=await API.call('getGradebook',{asigId:S.asigId,programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):(S.evalGroupName||'')});await route();toast('Evaluación retirada del promedio.');return;
    }
    if (a === 'finalgrade') {
      const st=S.gradebook?.students.find(x=>x.usuario===t.dataset.user);if(!st)return;
      const d=dialog('Registrar examen final · '+esc(st.nombre),'<form id="finalGradeForm"><div class="fld"><label>Vincular con un examen de la asignatura (opcional)</label><select id="fgExam"><option value="">Introducir nota manualmente</option>'+S.examenes.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===st.examenFinalId?'selected':'')+'>'+esc(x.titulo)+'</option>').join('')+'</select><small>Si lo vinculas, la nota se toma automáticamente del mejor intento calificado.</small></div><div class="fld"><label>Nota del examen final (0–100)</label><input id="fgScore" type="number" min="0" max="100" step=".01" value="'+(st.notaExamenFinal??'')+'" placeholder="Sin nota"></div><div class="fld"><label>Convocatoria</label><select id="fgCall">'+[1,2,3].map(n=>'<option value="'+n+'" '+(n===st.convocatoria?'selected':'')+'>'+n+(n===1?'ra':n===2?'da':'ra')+' convocatoria</option>').join('')+'</select></div><div class="fld"><label>Fecha del examen</label><input id="fgDate" type="date" value="'+esc(st.fechaExamen||'')+'"></div><div class="fld"><label>Observaciones</label><textarea id="fgNotes" rows="2">'+esc(st.observaciones||'')+'</textarea></div><div class="err" id="fgErr"></div><button class="btn" type="submit">Guardar nota final</button></form>');
      $('#fgExam').onchange=()=>{$('#fgScore').disabled=!!$('#fgExam').value;};$('#fgExam').onchange();$('#finalGradeForm').onsubmit=async ev=>{ev.preventDefault();try{await API.call('saveFinalGradeRecord',{asigId:S.asigId,usuario:st.usuario,examenId:$('#fgExam').value,notaExamen:$('#fgScore').value===''?null:Number($('#fgScore').value),convocatoria:Number($('#fgCall').value),fecha:$('#fgDate').value,observaciones:$('#fgNotes').value,programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):(S.evalGroupName||'')});d.close();S.gradebook=await API.call('getGradebook',{asigId:S.asigId,programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):(S.evalGroupName||'')});await route();toast('Nota final registrada.');}catch(ex){$('#fgErr').textContent=ex.message;}};
      return;
    }
    if (a === 'gradepdf' || a === 'gradexlsx' || a === 'gradeacta') {
      // Recargar justo antes de exportar, enviando siempre el ID del IB/grupo seleccionado.
      const groupId = S.programaActivo === 'ib' ? S.studentsGroupId : (S.evalGroupName || '');
      if (S.programaActivo === 'ib' && !groupId) {
        toast('Selecciona un IB o grupo antes de exportar.');
        return;
      }
      const freshBook = await API.call('getGradebook', {
        asigId: S.asigId,
        programCode: S.programaActivo,
        groupId
      });
      S.gradebook = {
        ...(freshBook || {}),
        items: Array.isArray(freshBook?.items) ? freshBook.items : [],
        students: Array.isArray(freshBook?.students) ? freshBook.students : []
      };
      if (a === 'gradepdf') return exportGradePdf();
      if (a === 'gradexlsx') return exportGradeXlsx();
      return exportFinalExamActa();
    }
    if (a === 'transcriptpdf') { return exportTranscriptPdf(); }

    if (a === 'ibgroupnew') {
      const d = dialog('Crear Instituto Bíblico', '<form id="ibgf"><div class="fld"><label>Nombre del IB</label><div class="in"><input id="ibgn" required placeholder="Ej. IB de Holguín"></div></div><div class="fld"><label>Localidad</label><div class="in"><input id="ibgl" placeholder="Ej. Holguín"></div></div><div class="err" id="ibge"></div><button class="btn" type="submit">Crear IB</button></form>');
      $('#ibgf').onsubmit = async ev => { ev.preventDefault(); try { await API.call('createIBGroup', { nombre: $('#ibgn').value.trim(), ubicacion: $('#ibgl').value.trim() }); d.close(); S.gruposIB = await API.call('getIBGroups'); route(); toast('IB creado.'); } catch (ex) { $('#ibge').textContent = ex.message; } };
      return;
    }
    if (a === 'ibgroupopen') return nav('ib-grupo/' + encodeURIComponent(id));
    if (a === 'ibprofassign') {
      const groupId = t.dataset.group || S.ibGroup?.grupo?.id;
      const current = S.ibGroup?.asignaturas?.find(x => x.id === id)?.profesorUsuario || '';
      const teachers = await API.call('getProfesores');
      const options = '<option value="">Sin asignar</option>' + teachers.map(p => '<option value="' + esc(p.usuario) + '"' + (p.usuario === current ? ' selected' : '') + '>' + esc(p.nombre) + '</option>').join('');
      const d = dialog('Asignar profesor a este grupo', '<form id="ibpf"><div class="fld"><label>Profesor responsable</label><div class="in"><select id="ibpteacher">' + options + '</select></div></div><div class="notice">La asignación afecta únicamente a ' + esc(S.ibGroup?.grupo?.nombre || 'este grupo') + '. El contenido de la asignatura sigue siendo compartido.</div><div class="err" id="ibperr"></div><button class="btn" type="submit">Guardar profesor</button></form>');
      $('#ibpf').onsubmit = async ev => { ev.preventDefault(); const btn = $('#ibpf button[type=submit]'); btn.disabled = true; try {
        await API.call('setIBGroupProfessor', { groupId, subjectId: id, profesorUsuario: $('#ibpteacher').value });
        d.close(); S.ibGroup = await API.call('getIBGroupDetails', { groupId }); await route(); toast('Profesor actualizado para este grupo.');
      } catch (ex) { $('#ibperr').textContent = ex.message; btn.disabled = false; } };
      return;
    }
    if (a === 'ibdirector') {
      if (esIBDirector()) { toast('Solo la administración general puede asignar directores.'); return; }
      const accounts = await API.call('getIBDirectorAccounts');
      const opts = accounts.map(x => '<option value="' + esc(x.usuario) + '"' + (x.grupoId && x.grupoId !== id ? ' disabled' : '') + '>' + esc(x.nombre) + ' · ' + esc(x.usuario) + (x.grupoId ? ' (ya asignado)' : '') + '</option>').join('');
      const d = dialog('Asignar director del IB', '<form id="ibdf"><div class="fld"><label>Tipo de asignación</label><div class="in"><select id="ibdmode"><option value="new">Crear cuenta nueva</option><option value="existing">Asignar cuenta existente</option></select></div></div>' +
        '<div id="ibdnew"><div class="fld"><label>Nombre completo</label><div class="in"><input id="ibdn" required placeholder="Nombre del director"></div></div><div class="fld"><label>Correo electrónico (opcional)</label><div class="in"><input id="ibde" type="email" placeholder="director@correo.com"></div></div></div>' +
        '<div id="ibdexisting" style="display:none"><div class="fld"><label>Cuenta existente</label><div class="in"><select id="ibdu">' + opts + '</select></div><small>Solo se pueden seleccionar cuentas no asignadas a otro grupo.</small></div></div>' +
        '<div class="err" id="ibder"></div><button class="btn" type="submit">Guardar asignación</button></form>');
      $('#ibdmode').onchange = () => { const fresh = $('#ibdmode').value === 'new'; $('#ibdnew').style.display = fresh ? '' : 'none'; $('#ibdexisting').style.display = fresh ? 'none' : ''; $('#ibdn').required = fresh; };
      $('#ibdf').onsubmit = async ev => { ev.preventDefault(); const btn = $('#ibdf button[type=submit]'); btn.disabled = true; try {
        const fresh = $('#ibdmode').value === 'new';
        const result = await API.call('saveIBDirector', { groupId: id, ...(fresh ? { nombre: $('#ibdn').value.trim(), email: $('#ibde').value.trim() } : { directorUsername: $('#ibdu').value }) });
        d.close(); if (result.credenciales) dlgCuentaCredenciales(result.credenciales);
        S.ibGroup = await API.call('getIBGroupDetails', { groupId: id }); await route();
        toast(result.created ? 'Cuenta creada y asignada al grupo.' : 'Director asignado al grupo.');
      } catch (ex) { $('#ibder').textContent = ex.message; btn.disabled = false; } };
      return;
    }
    if (a === 'ibstudentsadd') {
      const d = dialog('Matricular estudiantes', '<form id="ibsf"><div class="fld"><label>Nombres completos (uno por línea)</label><textarea id="ibsn" rows="10" required placeholder="Nombre Apellido&#10;Nombre Apellido"></textarea></div><p class="notice">Se crearán cuentas nuevas para el IB seleccionado. Se generarán usuarios y contraseñas aleatorias; no se usarán documentos de identidad.</p><div class="err" id="ibse"></div><button class="btn" type="submit"><i class="fas fa-user-plus"></i> Crear cuentas y matricular</button></form>');
      $('#ibsf').onsubmit = async ev => {
        ev.preventDefault();
        const names = $('#ibsn').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
        const btn = $('#ibsf button[type=submit]'); btn.disabled = true;
        try {
          const result = await API.call('createIBStudents', { groupId: id, estudiantes: names });
          const rows = result.credenciales || [];
          const csvRows = [['Estudiante','Usuario','Contraseña'], ...rows.map(x => [x.nombre,x.usuario,x.clave])];
          const html = '<div class="notice">' + result.creados + ' cuentas creadas en ' + esc(result.grupo) + '. Guarda estas credenciales ahora; solo se muestran en esta ocasión.</div>' +
            '<div class="card tw"><table><thead><tr><th>Estudiante</th><th>Usuario</th><th>Contraseña</th></tr></thead><tbody>' +
            rows.map(x => '<tr><td>' + esc(x.nombre) + '</td><td class="mono">' + esc(x.usuario) + '</td><td class="mono">' + esc(x.clave) + '</td></tr>').join('') +
            '</tbody></table></div><button class="btn" id="ibcredcsv">Descargar credenciales CSV</button>';
          d.close(); const cred = dialog('Credenciales generadas', html);
          $('#ibcredcsv').onclick = () => download('credenciales_IB.csv', csv(csvRows));
          S.ibGroup = await API.call('getIBGroupDetails', { groupId: id });
          S.gruposIB = await API.call('getIBGroups');
          route();
        } catch (ex) { $('#ibse').textContent = ex.message; btn.disabled = false; }
      };
      return;
    }
    if (a === 'ibsubjectnew') return dlgIBAsignatura(id || '');
    if (a === 'ibimportsubject') {
      const [catalog, teachers] = await Promise.all([API.call('getIBSubjectCatalog'), API.call('getProfesores')]);
      const options = catalog.map(x => '<option value="' + esc(x.id) + '">' + esc(x.nombre) + (x.enIB ? ' · ya vinculada al programa IB' : '') + '</option>').join('');
      const teacherOptions = teachers.map(x => '<option value="' + esc(x.usuario) + '">' + esc(x.nombre) + '</option>').join('');
      const d = dialog('Importar asignatura al IB', '<form id="ibif"><div class="fld"><label>Asignatura del catálogo compartido</label><div class="in"><select id="ibis" required>' + options + '</select></div></div><div class="fld"><label>Profesor responsable de este grupo</label><div class="in"><select id="ibip"><option value="">Sin asignar</option>' + teacherOptions + '</select></div></div><p class="notice">Se vinculará el contenido existente, sin duplicar módulos, exámenes ni materiales. La asignación del profesor será exclusiva para este IB.</p><div class="err" id="ibie"></div><button class="btn" type="submit">Importar asignatura</button></form>');
      $('#ibif').onsubmit = async ev => { ev.preventDefault(); try { const result = await API.call('importIBSubject', { groupId: id, subjectId: $('#ibis').value, profesorUsuario: $('#ibip').value }); d.close(); S.ibGroup = await API.call('getIBGroupDetails', { groupId: id }); S.gruposIB = await API.call('getIBGroups'); route(); toast('Asignatura vinculada. ' + result.estudiantesMatriculados + ' estudiantes matriculados.'); } catch (ex) { $('#ibie').textContent = ex.message; } };
      return;
    }
    if (a === 'ibopenasig') { S.asigId = id; await loadAsigData(); shell(); return nav('modulos'); }
    if (a === 'mas') { e.preventDefault(); return dialog('Más secciones', (esEst()
      ? [['anuncios','fa-bullhorn','Anuncios'],['foro','fa-comments','Foro de dudas']]
      : [['anuncios','fa-bullhorn','Anuncios'],['foro','fa-comments','Foro de dudas'],['progreso','fa-chart-line','Progreso'],['ajustes','fa-gear','Ajustes'],...(esTecnologia() ? [['cuentas','fa-user-shield','Gestión de cuentas'],['aprobaciones','fa-shield-halved','Autorizaciones']] : []),...(esDir() ? (S.programaActivo === 'ib' ? [['ib','fa-building-columns','Institutos Bíblicos'],['base','fa-database','Base de estudiantes / Expedientes']] : [['direccion','fa-sitemap','Dirección'],['base','fa-database','Base de estudiantes / Expedientes']]) : []),['asignaturas','fa-graduation-cap','Asignaturas']])
      .map(n => `<a class="opt" href="#/${n[0]}"><i class="fas ${n[1]}"></i><span><b>${n[2]}</b></span></a>`).join('')); }
    if (a === 'reintentar') { S.resExamen = null; return route(); }
    if (a === 'cancelex') return nav('examenes');
    if (a === 'newasig') return dlgAsignatura();
    if (a === 'asigopen') { S.asigId = id; await loadAsigData(); shell(); return nav(esEst() ? 'panel' : (S.programaActivo === 'ib' ? 'modulos' : 'resumen')); }
    if (a === 'npesta') return dlgPesta(null);
    if (a === 'pmedit') return dlgPesta(S.pestanas.find(x => x.id === id));
    if (a === 'pmdel') { if (confirm('¿Eliminar este módulo? El progreso asociado también se borra.')) { await API.call('deletePestana', { auth: authCod(), asigId: S.asigId, id }); toast('Módulo eliminado.'); return reroute(); } return; }
    if (a === 'pmvis') { const m = S.pestanas.find(x => x.id === id); await API.call('savePestana', { auth: authCod(), pesta: { ...m, visible: m.visible === false } }); return reroute(); }
    if (a === 'pmup' || a === 'pmdown') { await API.call('moverPestana', { auth: authCod(), asigId: S.asigId, id, dir: a === 'pmup' ? 'up' : 'down' }); return reroute(); }
    if (a === 'xnew') return nav('examen-editar/nuevo');
    if (a === 'xdel') { if (confirm('¿Eliminar el examen con sus preguntas y notas?')) { await API.call('deleteExamen', { auth: authCod(), asigId: S.asigId, id }); toast('Examen eliminado.'); return reroute(); } return; }
    if (a === 'xvis') { const ex = await API.call('getExamen', { id }); await API.call('saveExamen', { auth: authCod(), examen: { ...ex, visible: ex.visible === false } }); return reroute(); }
    if (a === 'qadd') { S.editQs.push({ tipo: 'sm', texto: '', opciones: ['', '', '', ''], correcta: 0, puntos: 2 }); return renderQs(); }
    if (a === 'qdel') { S.editQs.splice(+t.closest('.qcard').dataset.qi, 1); return renderQs(); }
    if (a === 'qup' || a === 'qdown') { const i = +t.closest('.qcard').dataset.qi, j = i + (a === 'qup' ? -1 : 1); if (j >= 0 && j < S.editQs.length) { [S.editQs[i], S.editQs[j]] = [S.editQs[j], S.editQs[i]]; } return renderQs(); }
    if (a === 'csvres') {
      const map = {};
      S.resIntentos.forEach(i => { const o = map[i.usuario] || (map[i.usuario] = { nombre: i.nombre, n: 0, mejor: null, total: null, ultimo: '' }); o.n++; if (o.mejor == null || i.puntaje > o.mejor) { o.mejor = i.puntaje; o.total = i.total; } o.ultimo = i.fecha; });
      return download('resultados.csv', csv([['Estudiante', 'Intentos', 'Mejor nota', 'Total', 'Último'], ...Object.values(map).map(o => [o.nombre, o.n, o.mejor ?? '', o.total ?? '', o.ultimo])]));
    }
    if (a === 'csvmx') {
      if (!window.XLSX) throw new Error('No se pudo cargar el módulo de Excel. Recarga la página e inténtalo otra vez.');
      const ms=S.pestanas.filter(x=>x.visible!==false), xs=S.examenes.filter(x=>x.visible!==false);
      const notas={};
      (S.intentosAsig||[]).forEach(i=>{const o=notas[i.usuario]||(notas[i.usuario]={});if(o[i.examenId]==null||Number(i.puntaje)>Number(o[i.examenId]))o[i.examenId]=i.puntaje;});
      const alumnos=[...S.matriculados].sort((a,b)=>(a.grupo||'').localeCompare(b.grupo||'')||(a.nombre||'').localeCompare(b.nombre||''));
      const headers=['Estudiante','Grupo',...ms.map(m=>m.titulo),...xs.map(x=>x.titulo),'Módulos completados','Exámenes realizados','Progreso total (%)'];
      const rows=alumnos.map(m=>{
        const doneModules=ms.filter(mm=>moduleIsDone(m.usuario,mm)).length;
        const doneExams=xs.filter(x=>notas[m.usuario]?.[x.id]!=null).length;
        return [m.nombre||'',m.grupo||'',...ms.map(mm=>moduleIsDone(m.usuario,mm)?'Completado':'Pendiente'),...xs.map(x=>notas[m.usuario]?.[x.id]!=null?Number(notas[m.usuario][x.id]):'Pendiente'),doneModules+'/'+ms.length,doneExams+'/'+xs.length,progresoDe(m.usuario).pct];
      });
      const data=[['Seminario Teológico Bautista de Cuba Oriental'],['Asignatura: '+(asig()?.nombre||'')],['Fecha de exportación: '+new Date().toLocaleDateString('es')],[],headers,...rows];
      const ws=XLSX.utils.aoa_to_sheet(data);
      const lastCol=Math.max(0,headers.length-1), headerRow=4, lastRow=headerRow+rows.length;
      ws['!cols']=[{wch:30},{wch:20},...ms.map(()=>({wch:22})),...xs.map(()=>({wch:20})),{wch:21},{wch:20},{wch:19}];
      ws['!freeze']={xSplit:2,ySplit:5,topLeftCell:'C6',activePane:'bottomRight',state:'frozen'};
      ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:headerRow,c:0},e:{r:lastRow,c:lastCol}})};
      ws['!rows']=[{hpt:26},{hpt:21},{hpt:19},{hpt:8},{hpt:34},...rows.map(()=>({hpt:22}))];
      const border={top:{style:'thin',color:{rgb:'D5DEE8'}},bottom:{style:'thin',color:{rgb:'D5DEE8'}},left:{style:'thin',color:{rgb:'D5DEE8'}},right:{style:'thin',color:{rgb:'D5DEE8'}}};
      for(let c=0;c<=lastCol;c++){
        const cell=ws[XLSX.utils.encode_cell({r:headerRow,c})];
        if(cell)cell.s={font:{bold:true,color:{rgb:'FFFFFF'},sz:10},fill:{fgColor:{rgb:'173F68'}},alignment:{horizontal:'center',vertical:'center',wrapText:true},border};
      }
      for(let r=headerRow+1;r<=lastRow;r++)for(let c=0;c<=lastCol;c++){
        const ref=XLSX.utils.encode_cell({r,c}),cell=ws[ref];if(!cell)continue;
        cell.s={font:{color:{rgb:'26384A'},sz:10},fill:{fgColor:{rgb:r%2?'F3F6FA':'FFFFFF'}},alignment:{vertical:'center',horizontal:c>=2?'center':'left',wrapText:true},border};
        if(c===lastCol){cell.s.font={bold:true,color:{rgb:'173F68'},sz:10};cell.s.numFmt='0"%"';}
      }
      ['A1'].forEach(ref=>{if(ws[ref])ws[ref].s={font:{bold:true,color:{rgb:'173F68'},sz:16}};});
      ['A2','A3'].forEach(ref=>{if(ws[ref])ws[ref].s={font:{color:{rgb:'526477'},sz:10}};});
      const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Progreso');
      XLSX.writeFile(wb,'Progreso_'+norm(asig()?.nombre||'asignatura')+'.xlsx');
      toast('Archivo Excel preparado con '+alumnos.length+' estudiantes.');
      return;
    }
    if (a === 'progressreport') {
      const ms=S.pestanas.filter(x=>x.visible!==false),xs=S.examenes.filter(x=>x.visible!==false);
      const alumnos=[...S.matriculados].sort((a,b)=>(a.grupo||'').localeCompare(b.grupo||'')||(a.nombre||'').localeCompare(b.nombre||''));
      const notas={};
      (S.intentosAsig||[]).forEach(i=>{const o=notas[i.usuario]||(notas[i.usuario]={});if(o[i.examenId]==null||Number(i.puntaje)>Number(o[i.examenId]))o[i.examenId]=i.puntaje;});
      const percentages=alumnos.map(m=>progresoDe(m.usuario).pct);
      const average=percentages.length?Math.round(percentages.reduce((a,b)=>a+b,0)/percentages.length):0;
      const complete=percentages.filter(p=>p===100).length;
      const atRisk=percentages.filter(p=>p<40).length;
      const detail=alumnos.map(m=>{
        const pr=progresoDe(m.usuario);
        const modules=ms.map(mm=>'<li>'+esc(mm.titulo)+': '+(moduleIsDone(m.usuario,mm)?'Completado':'Pendiente')+'</li>').join('');
        const exams=xs.map(x=>'<li>'+esc(x.titulo)+': '+(notas[m.usuario]?.[x.id]!=null?esc(notas[m.usuario][x.id]+' puntos'):'Sin intento')+'</li>').join('');
        return '<section style="margin:14px 0;padding:12px;border:1px solid #d7e0e9;border-radius:8px;page-break-inside:avoid"><h3 style="margin:0 0 5px">'+esc(m.nombre)+'</h3><p class="muted">'+esc(m.grupo||'Sin grupo')+' · '+pr.done+' de '+pr.tot+' actividades · <b>'+pr.pct+'%</b></p><div style="height:8px;background:#e8edf3;border-radius:8px;overflow:hidden;margin:8px 0 10px"><div style="height:100%;width:'+pr.pct+'%;background:#1d6b91"></div></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div><b>Módulos</b><ul>'+ (modules||'<li>No hay módulos</li>')+'</ul></div><div><b>Exámenes</b><ul>'+(exams||'<li>No hay exámenes</li>')+'</ul></div></div></section>';
      }).join('');
      const summary='<div class="meta"><b>Asignatura: '+esc(asig()?.nombre||'')+'</b><b>Fecha: '+new Date().toLocaleDateString('es')+'</b><span>Estudiantes matriculados: '+alumnos.length+'</span><span>Avance promedio: '+average+'%</span><span>Con el curso completado: '+complete+'</span><span>Necesitan seguimiento (menos del 40%): '+atRisk+'</span><span>Módulos activos: '+ms.length+'</span><span>Exámenes activos: '+xs.length+'</span></div>';
      const table='<h2>Resumen del grupo</h2><table><thead><tr><th>Estudiante</th><th>Grupo</th><th>Actividades</th><th>Avance</th><th>Situación</th></tr></thead><tbody>'+alumnos.map(m=>{const p=progresoDe(m.usuario);return '<tr><td>'+esc(m.nombre)+'</td><td>'+esc(m.grupo||'')+'</td><td>'+p.done+'/'+p.tot+'</td><td>'+p.pct+'%</td><td>'+(p.pct===100?'Completado':p.pct<40?'Requiere seguimiento':'En progreso')+'</td></tr>';}).join('')+'</tbody></table>';
      const body='<header><img src="'+esc(C.logo)+'"><div><h1>Informe de progreso académico</h1><p>'+esc(C.school)+' · '+esc(asig()?.nombre||'')+'</p></div></header>'+summary+table+'<h2>Seguimiento individual</h2>'+(detail||'<p class="empty">No hay estudiantes matriculados para este informe.</p>')+'<p class="muted" style="margin-top:22px">Informe generado desde el registro de progreso de la plataforma. El porcentaje refleja módulos completados y exámenes realizados; no sustituye la valoración académica del profesor.</p>';
      return printDocument('Informe de progreso · '+(asig()?.nombre||''),body);
    }
    if (a === 'matgrupo') return dlgMatricularGrupo();
    if (a === 'matalum') return dlgMatricularAlumnos();
    if (a === 'desmatgrupo') return dlgDesmatricularGrupo();
    if (a === 'reset-progress') {
      if (!esTecnologia()) throw new Error('Solo Tecnología puede borrar el progreso de un estudiante.');
      const usuario = t.dataset.user;
      if (!confirm('¿Borrar TODO el progreso, intentos y calificaciones de ' + usuario + ' en esta asignatura? Se conservarán su cuenta y matrícula. Esta acción no se puede deshacer.')) return;
      const result = await API.call('resetStudentProgress', { asigId: S.asigId, usuario });
      const deleted = result.eliminados || {};
      toast('Restablecido: ' + (deleted.progress || 0) + ' registros de progreso y ' + (deleted.attempts || 0) + ' intentos/calificaciones.');
      return reroute();
    }
    if (a === 'quitar') { if (!esDir()) throw new Error('Solo rectoría, decanato o secretaría pueden retirar estudiantes.'); if (confirm('¿Quitar a este estudiante de la asignatura?')) { await API.call('desmatricular', { auth: authCod(), asigId: S.asigId, usuario: t.dataset.user }); toast('Estudiante retirado de la asignatura.'); return reroute(); } return; }
    if (a === 'nanuncio') { nav('anuncios'); setTimeout(() => $('#at')?.focus(), 300); return; }
    if (a === 'aedit') { const an = S.anuncios.find(x => x.id === id); $('#aid').value = an.id; $('#at').value = an.titulo; $('#ag').value = an.tag || ''; $('#ab').value = an.cuerpo; $('#ap').checked = !!an.pin; $('#abtn').innerHTML = '<i class="fas fa-check"></i> Guardar cambios'; $('#acan').style.display = ''; $('#at').focus(); return; }
    if (a === 'acancel') { $('#aid').value = ''; $('#af2').reset(); $('#abtn').innerHTML = '<i class="fas fa-bullhorn"></i> Publicar anuncio'; $('#acan').style.display = 'none'; return; }
    if (a === 'adel') { if (confirm('¿Eliminar este anuncio?')) { await API.call('deleteAnuncio', { auth: authCod(), id }); toast('Anuncio eliminado.'); return reroute(); } return; }
    if (a === 'asigdel') {
      if (confirm('¿ELIMINAR la asignatura completa? Esta acción no se puede deshacer.')) { await API.call('deleteAsignatura', { auth: authCod(), id: S.asigId }); toast('Asignatura eliminada.'); S.asigId = null; await loadAsigs(); shell(); return nav('asignaturas'); }
      return;
    }
    if (a === 'basetab') { S.baseTab=t.dataset.tab==='expedientes'?'expedientes':'base'; return route(); }
    if (a === 'studentprofile') { const student=S.estudiantes.find(x=>x.usuario===t.dataset.user); if(student)return dlgExpediente(student); return; }
    if (a === 'bulkgroup') return dlgCambioGrupoGrupal();
    if (a === 'grouphistory') { const student=S.estudiantes.find(x=>x.usuario===t.dataset.user); if(student)return dlgHistorialGrupo(student); return; }
    if (a === 'badd') return dlgEstudiante(null);
    if (a === 'bimp') return dlgImportar();
    if (a === 'bedit') return dlgEstudiante(S.estudiantes.find(x => x.id === id));
    if (a === 'btoggle') { const s2 = S.estudiantes.find(x => x.id === id); await API.call('saveEstudiante', { auth: authCod(), est: { ...s2, estado: s2.estado === 'Activo' ? 'Inactivo' : 'Activo' } }); toast('Estado actualizado.'); return route(); }
    if (a === 'bdel') { if (confirm('¿Eliminar este estudiante de la base de datos?')) { await API.call('deleteEstudiante', { auth: authCod(), id }); toast('Estudiante eliminado.'); return route(); } return; }
    if (a === 'approveDeletion' || a === 'rejectDeletion') { if (!confirm(a === 'approveDeletion' ? '¿Confirmas eliminar definitivamente esta asignatura y todo su contenido?' : '¿Confirmas rechazar la solicitud?')) return; await API.call('reviewDeletionRequest', { auth: authCod(), id, decision: a === 'approveDeletion' ? 'approve' : 'reject' }); toast(a === 'approveDeletion' ? 'Eliminación autorizada y ejecutada.' : 'Solicitud rechazada; la asignatura permanece.'); S.deletionRequests = await API.call('getDeletionRequests', { auth: authCod() }); await loadAsigs(); return route(); }
    if (a === 'asigprof') return dlgAsignarProfesor(id);
    if (a === 'asigdel2') { if (confirm(esTecnologia() ? '¿Eliminar definitivamente esta asignatura y todo su contenido?' : '¿Enviar a Tecnología una solicitud para eliminar esta asignatura? No se borrará hasta que sea autorizada.')) { const result = await API.call('deleteAsignatura', { auth: authCod(), id }); toast(result.requested ? 'Solicitud enviada a Tecnología para su autorización.' : 'Asignatura eliminada.'); if (!result.requested) await loadAsigs(); return route(); } return; }
    if (a === 'profnew') return dlgProfesorNuevo();
    if (a === 'staffreset') {
      if (!esTecnologia()) throw new Error('Solo Tecnología puede restablecer credenciales del personal.');
      const account = (S.cuentasPersonal || []).find(x => x.usuario === t.dataset.user);
      if (!account || account.usuario === S.sesion.usuario) return toast('No se puede restablecer esta cuenta desde aquí.');
      if (!confirm('¿Generar una nueva credencial para ' + account.nombre + '? Se cerrarán sus sesiones actuales.')) return;
      const result = await API.call('resetStaffCredential', { usuario: account.usuario });
      dlgCuentaCredenciales(result.credenciales); return route();
    }
    if (a === 'profreset') { const pr = S.profesores.find(x => x.usuario === t.dataset.user); if (!confirm('¿Generar una nueva contraseña para ' + (pr?.nombre || 'este profesor') + '?')) return; const r = await API.call('resetClaveProfesor', { auth: authCod(), usuario: t.dataset.user }); dlgCredenciales(r.credenciales); return route(); }
    if (a === 'profdel') { if (!confirm('¿Eliminar esta cuenta de profesor? Sus asignaturas quedarán sin profesor asignado.')) return; await API.call('deleteProfesor', { auth: authCod(), usuario: t.dataset.user }); toast('Profesor eliminado.'); return route(); }
    if (a === 'chattoggle') { const r = await API.call('setChatAbierto', { auth: authCod(), asigId: S.asigId, abierto: !S.chat.abierto }); S.chat.abierto = r.abierto; toast(r.abierto ? 'Se permiten nuevas participaciones.' : 'Se cerraron las nuevas participaciones.'); return route(); }
    if (a === 'threadback') return nav('foro');
    if (a === 'threadclose') { if (!confirm('¿Finalizar esta conversación? Se conservará en el historial.')) return; await API.call('cerrarConversacion', { asigId: S.asigId, threadId: id }); toast('Conversación finalizada.'); return route(); }
    if (a === 'threaddel') { if (!confirm('¿Eliminar esta conversación y todas sus respuestas? Esta acción no se puede deshacer.')) return; await API.call('eliminarConversacion', { asigId: S.asigId, threadId: id }); toast('Conversación eliminada.'); return nav('foro'); }
    if (a === 'postdel') { if (!confirm('¿Eliminar esta respuesta?')) return; await API.call('eliminarRespuesta', { asigId: S.asigId, postId: id }); toast('Respuesta eliminada.'); return route(); }
    if (a === 'navforo') return nav('foro');
  } catch (ex) { toast(ex.message); }
});

BIND.base=()=>{
 const search=$('#bsq'),group=$('#bgr');
 const filter=()=>{const q=norm(search?.value||''),g=group?.value||'';$('#btab tbody tr').forEach(row=>{row.hidden=!(row.dataset.b.includes(q)&&(!g||row.dataset.g===g));});};
 search?.addEventListener('input',filter);group?.addEventListener('change',filter);
 $('#expSearch')?.addEventListener('input',ev=>{const q=norm(ev.target.value);S.expedienteSearch=ev.target.value;$$('[data-exp]').forEach(card=>{card.hidden=!!q&&!card.dataset.exp.includes(q);});});
};
/* ---------- binds por vista ---------- */
BIND.anuncios = () => {
  const f = $('#af2'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    try {
      await API.call('saveAnuncio', { auth: authCod(), anuncio: { id: $('#aid').value || null, asignaturaId: S.asigId, titulo: $('#at').value.trim(), tag: $('#ag').value.trim(), cuerpo: $('#ab').value.trim(), pin: $('#ap').checked } });
      toast('Anuncio publicado.'); await loadAsigData(); route();
    } catch (ex) { toast(ex.message); }
  };
};
BIND['examen-editar'] = () => {
  renderQs();
  const f = $('#ef'); if (!f) return;
  $('#view').addEventListener('input', e => {
    const el = e.target, card = el.closest('.qcard'); if (!card) return;
    const i = +card.dataset.qi, q = S.editQs[i]; if (!q) return;
    if (el.dataset.f === 'texto') q.texto = el.value;
    if (el.dataset.f === 'puntos') q.puntos = +el.value || 1;
    if (el.dataset.f === 'opt') { q.opciones = q.opciones || ['', '', '', '']; q.opciones[+el.dataset.oi] = el.value; }
    if (el.dataset.f === 'rubric') { q.metadata = q.metadata || {}; q.metadata.rubric = el.value; }
  });
  $('#view').addEventListener('change', e => {
    const el = e.target, card = el.closest('.qcard'); if (!card) return;
    const i = +card.dataset.qi, q = S.editQs[i]; if (!q) return;
    if (el.dataset.f === 'tipo') { q.tipo = el.value; q.metadata = {}; q.opciones = el.value === 'vf' ? ['Verdadero','Falso'] : (el.value === 'sm' ? ['','','',''] : []); q.correcta = 0; renderQs(); }
    if (el.dataset.f === 'correcta') q.correcta = +el.value;
  });
  f.onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await API.call('saveExamen', { auth: authCod(), examen: { id: S.editExam.id, asignaturaId: S.asigId, titulo: $('#et').value.trim(), descripcion: $('#ed').value.trim(), visible: $('#ev').checked, permitirReintento: $('#eretake').checked, tiempoLimiteMinutos: $('#etime').value === '' ? null : Number($('#etime').value), preguntas: S.editQs } });
      toast('Examen guardado.'); await loadAsigData(); nav('examenes');
    } catch (ex) { toast(ex.message); }
  };
};
BIND.ajustes = () => {
  const f = $('#ajf'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    try { await API.call('saveAsignatura', { auth: authCod(), asig: { id: S.asigId, nombre: $('#ajn').value.trim(), descripcion: $('#ajd').value.trim(), color: $('#ajc').value } }); toast('Ajustes guardados.'); await loadAsigs(); shell(); route(); }
    catch (ex) { toast(ex.message); }
  };
};
BIND.base = () => {
  const q = $('#bsq'), g = $('#bgr');
  const filt = () => { const s = norm(q?.value || ''), gr = g?.value || ''; $('#btab tbody tr').forEach(tr => tr.style.display = (!s || tr.dataset.b.includes(s)) && (!gr || tr.dataset.g === gr) ? '' : 'none'); };
  q && (q.oninput = filt); g && (g.onchange = filt);
  const exp=$('#expSearch');
  if(exp) exp.oninput=()=>{const value=norm(exp.value);S.expedienteSearch=exp.value;$('[data-exp]').forEach(card=>{card.hidden=!!value&&!norm(card.dataset.exp||'').includes(value);});};
};

BIND.evaluaciones = () => {
  const groupSel=$('#evalgroupselect');
  if(groupSel) groupSel.onchange=async()=>{ if(S.programaActivo==='ib') S.studentsGroupId=groupSel.value; else S.evalGroupName=groupSel.value; await route(); };
  $$('[data-grade-item]').forEach(inp=>inp.onchange=async()=>{
    const val=inp.value;
    if(val===''||!Number.isFinite(Number(val)))return;
    inp.disabled=true;
    try{const scrollY=window.scrollY;await API.call('saveGradeScore',{itemId:inp.dataset.gradeItem,usuario:inp.dataset.gradeUser,nota:Number(val),programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):(S.evalGroupName||'')});toast('Calificación guardada.');S.gradebook=await API.call('getGradebook',{asigId:S.asigId,programCode:S.programaActivo,groupId:S.programaActivo==='ib'?(S.studentsGroupId||''):(S.evalGroupName||'')});await route();requestAnimationFrame(()=>window.scrollTo({top:scrollY,behavior:'auto'}));}
    catch(e){toast(e.message);inp.disabled=false;}
  });
};
BIND.certificacion = () => {
 const f=$('#transcriptSearch');if(!f)return;
 f.onsubmit=async e=>{
  e.preventDefault();
  const user=($('#transcriptUser')?.value||'').trim();
  const btn=f.querySelector('button[type="submit"]'),err=$('#transcriptError');
  if(!user){if(err)err.textContent='Selecciona un estudiante.';return;}
  if(btn){btn.disabled=true;btn.innerHTML='<i class="fas fa-spinner fa-spin"></i> Consultando expediente…';}
  if(err)err.textContent='';
  S.transcript=null;
  try{
   const result=await API.call('getStudentTranscript',{usuario:user,programCode:S.programaActivo});
   if(!result?.estudiante||!Array.isArray(result.asignaturas))throw new Error('El servidor no devolvió un expediente académico válido.');
   S.transcript=result;
   await route();
  }catch(ex){
   if(err)err.textContent=ex.message||'No se pudo consultar el expediente.';
   else toast(ex.message);
   if(btn){btn.disabled=false;btn.innerHTML='<i class="fas fa-search"></i> Consultar expediente';}
  }
 };
};

BIND.estudiantes = () => { /* acciones por delegación global */ };
BIND.resultados = () => { /* idem */ };
BIND.revision = () => {
  const f=$('#reviewform'); if(!f)return;
  f.onsubmit=async e=>{e.preventDefault();const a=S.reviewAttempt.intento;const calificaciones=S.reviewAttempt.preguntas.filter(q=>q.tipo === 'red').map(q=>({preguntaId:q.id,puntos:Number(f.querySelector('[name="score_'+q.id+'"]').value)}));try{await API.call('revisarIntento',{intentoId:a.id,calificaciones,comentario:$('#reviewcomment').value});toast('Calificación final guardada.');nav('resultados/'+a.examenId);}catch(ex){toast(ex.message);}};
};

BIND.resumen = () => { /* idem */ };


/* Libro de evaluaciones y certificación */


function printDocument(title,body){
 const w=window.open('','_blank');
 if(!w){toast('El navegador bloqueó la ventana del documento. Permite las ventanas emergentes para este sitio y vuelve a pulsar Imprimir / PDF.');return false;}
 try{
  w.document.open();
  w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#1b2e3e;margin:0}header{display:flex;align-items:center;gap:12px;border-bottom:3px solid #c7a24a;padding-bottom:12px;margin-bottom:18px}header img{width:58px;height:58px;object-fit:contain}h1{font-size:20px;margin:0;color:#153653}h2{font-size:16px;color:#153653;margin:18px 0 8px}h3{font-size:14px;color:#153653}p{margin:5px 0;line-height:1.45}table{width:100%;border-collapse:collapse;font-size:10px;margin:10px 0 16px;page-break-inside:auto}thead{display:table-header-group}tr{page-break-inside:avoid}th,td{border:1px solid #cbd5df;padding:6px;text-align:left}th{background:#153653;color:#fff}tr:nth-child(even){background:#f2f5f8}.muted{color:#607080}.sign{margin-top:48px;display:flex;justify-content:space-around;gap:28px}.sign div{border-top:1px solid #536474;padding:8px 15px;min-width:190px;text-align:center}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;padding:10px;background:#f2f5f8;border:1px solid #dbe2e8}.empty{padding:12px;background:#f8fafc;border:1px solid #dbe2e8}@media print{button{display:none}}</style></head><body>'+body+'</body></html>');
  w.document.close();w.focus();
  let printed=false;const doPrint=()=>{if(printed||w.closed)return;printed=true;try{w.focus();w.print();}catch(e){toast('El documento está listo, pero no se pudo abrir el diálogo de impresión.');}};
  w.addEventListener('load',()=>setTimeout(doPrint,250),{once:true});
  setTimeout(doPrint,900);
  return true;
 }catch(error){try{w.close();}catch(_){}toast('No se pudo preparar el documento: '+(error.message||'error de impresión'));return false;}
}
function gradeReportHtml(){
 const g=S.gradebook||{items:[],students:[]};
 // El examen final se presenta una sola vez; el acumulado es el cierre automático del curso.
 const allItems=Array.isArray(g.items)?g.items:[];
 const items=allItems.filter(x=>!/^examen\s+final(?:\s|$)/i.test(String(x.titulo||'').trim()));
 const finalScore=st=>{
   if(st.notaExamenFinal!==null&&st.notaExamenFinal!==undefined&&st.notaExamenFinal!=='')return Number(st.notaExamenFinal);
   const it=allItems.find(x=>/examen.*final|final.*examen/i.test(String(x.titulo||'')));
   const v=it?st.grades?.[it.id]:null;
   if(!v)return null;
   const n=Number(v.score),max=Number(it.maximo||100);
   return Number.isFinite(n)&&max>0?(it.tipo==='manual'?n/max*100:n):null;
 };
 return '<header><img src="'+esc(C.logo)+'"><div><h1>Seminario Teológico Bautista de Cuba Oriental</h1><p>Registro general de evaluaciones · '+esc(asig()?.nombre||'')+'</p></div></header><h2>Resumen de calificaciones</h2><p class="muted">Fecha de emisión: '+new Date().toLocaleDateString('es')+' · Promedio del grupo: '+Number(g.promedioGrupo||0).toFixed(2)+'/100</p><table><thead><tr><th>Estudiante</th>'+items.map(x=>'<th>'+esc(x.titulo)+'<br><small>Peso '+x.peso+'</small></th>').join('')+'<th>Examen final</th><th>Acumulado</th></tr></thead><tbody>'+g.students.map(st=>'<tr><td>'+esc(st.nombre)+'</td>'+items.map(it=>{const v=st.grades?.[it.id];return '<td>'+(v?Number(v.score).toFixed(2)+'/'+it.maximo:'—')+'</td>';}).join('')+'<td>'+(finalScore(st)==null?'—':finalScore(st).toFixed(2))+'</td><td><b>'+Number(st.acumulado).toFixed(2)+'</b></td></tr>').join('')+'</tbody></table><div class="sign"><div>Firma del profesor</div><div>Firma de Secretaría Académica</div></div>';
}
function exportGradePdf(){printDocument('Evaluaciones · '+(asig()?.nombre||''),gradeReportHtml());}
function exportGradeXlsx(){
 if(!window.XLSX){toast('No se pudo cargar el módulo de Excel. Recarga la página e inténtalo otra vez.');return;}
 const g=S.gradebook||{items:[],students:[]},items=g.items||[];
 const headers=['No.','Estudiante','Usuario','Grupo',...items.map(x=>x.titulo+' ('+x.peso+' pts)'), 'Acumulado / 100','Examen final / 100'];
 const rows=g.students.map((st,i)=>[i+1,st.nombre,st.usuario,st.grupo,...items.map(it=>{const v=st.grades?.[it.id];return v?Number(v.score):null;}),Number(st.acumulado),st.notaExamenFinal]);
 const ws=XLSX.utils.aoa_to_sheet([['Seminario Teológico Bautista de Cuba Oriental'],['Asignatura: '+(asig()?.nombre||'' )],['Promedio del grupo: '+Number(g.promedioGrupo||0).toFixed(2)],headers,...rows]);
 ws['!cols']=[{wch:6},{wch:30},{wch:22},{wch:18},...items.map(()=>({wch:20})),{wch:18},{wch:18}];
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Evaluaciones');XLSX.writeFile(wb,'Evaluaciones_'+(asig()?.nombre||'asignatura').replace(/[^a-z0-9]+/gi,'_')+'.xlsx');
}
function exportFinalExamActa(){
 if(!window.XLSX){toast('No se pudo cargar el módulo de Excel. Recarga la página e inténtalo otra vez.');return;}
 const g=S.gradebook||{students:[]},students=Array.isArray(g.students)?g.students:[],footer=7+students.length;
 const rows=Array.from({length:footer+3},()=>Array(20).fill(null));
 rows[1][0]='Seminario Teológico Bautista de Cuba Oriental';rows[1][5]='ACTA DE COMPARECENCIA A EXAMEN FINAL';
 rows[2][11]='Año:';rows[2][16]='Semestre:';rows[3][0]='Asignatura:';rows[3][11]='Tipo de Curso';
 rows[4][0]='No';rows[4][1]='1er Apellido';rows[4][2]='2do Apellido';rows[4][3]='Nombres';rows[4][4]='1ra convocatoria u ordinaria';rows[4][10]='2da convocatoria';rows[4][15]='3ra Convoc. o extraord.';
 rows[5][4]='Firma del';rows[5][5]='Fecha';rows[5][8]='Calificación';rows[5][10]='Firma del';rows[5][11]='Fecha';rows[5][14]='Nota';rows[5][15]='Firma del';rows[5][16]='Fecha';rows[5][19]='Nota';
 rows[6][4]='Alumno';rows[6][5]='D';rows[6][6]='M';rows[6][7]='A';rows[6][8]='Exam.';rows[6][9]='Final';rows[6][10]='Alumno';rows[6][11]='D';rows[6][12]='M';rows[6][13]='A';rows[6][14]='Final';rows[6][15]='Alumno';rows[6][16]='D';rows[6][17]='M';rows[6][18]='A';rows[6][19]='Final';
 const splitName=n=>{const a=String(n||'').trim().split(/\s+/);return {first:a.length>1?a[a.length-2]:'',second:a.length>2?a[a.length-1]:'',given:a.length>2?a.slice(0,-2).join(' '):a[0]||''};};
 // Las notas finales almacenadas como proporción (0–1) se muestran en escala 0–100.
 const finalGrade=v=>{if(v===null||v===undefined||v==='')return v;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=1?n*100:v;};
 students.forEach((s,i)=>{const r=7+i,n=splitName(s.nombre);rows[r][0]=i+1;rows[r][1]=n.first;rows[r][2]=n.second;rows[r][3]=n.given;
   const dt=s.fechaExamen?new Date(s.fechaExamen+'T12:00:00'):null,call=Number(s.convocatoria||1);
   if(call===1){rows[r][4]='';if(dt){rows[r][5]=dt.getDate();rows[r][6]=dt.getMonth()+1;rows[r][7]=dt.getFullYear();}rows[r][8]=s.notaExamenFinal;rows[r][9]=finalGrade(s.notaCursoRegistrada??s.notaCurso);}
   if(call===2){rows[r][10]='';if(dt){rows[r][11]=dt.getDate();rows[r][12]=dt.getMonth()+1;rows[r][13]=dt.getFullYear();}rows[r][14]=finalGrade(s.notaCursoRegistrada??s.notaCurso);}
   if(call===3){rows[r][15]='';if(dt){rows[r][16]=dt.getDate();rows[r][17]=dt.getMonth()+1;rows[r][18]=dt.getFullYear();}rows[r][19]=finalGrade(s.notaCursoRegistrada??s.notaCurso);}
 });
 rows[2][14]=new Date().getFullYear();rows[3][1]=asig()?.nombre||'';
 rows[footer][4]='Nombre y Apellidos del Profesor: '+(S.sesion.nombre||'');rows[footer][10]='Nombre y Apellidos del Profesor: '+(S.sesion.nombre||'');rows[footer][15]='Nombre y Apellidos del Profesor: '+(S.sesion.nombre||'');
 rows[footer+2][4]='Firma';rows[footer+2][10]='Firma';rows[footer+2][15]='Firma';
 const ws=XLSX.utils.aoa_to_sheet(rows);
 // La plantilla tiene exactamente 20 columnas (A:T); evita dos columnas residuales.
 ws['!cols']=[{wch:5},{wch:15},{wch:15},{wch:25},{wch:10},{wch:5},{wch:5},{wch:7},{wch:10},{wch:10},{wch:10},{wch:5},{wch:5},{wch:7},{wch:10},{wch:10},{wch:5},{wch:5},{wch:7},{wch:10}];
 ws['!rows']=Array.from({length:rows.length},(_,r)=>({hpt:r<=3?22:r<=6?30:r<footer?22:r===footer?28:22}));
 ws['!pageSetup']={orientation:'landscape',fitToWidth:1,fitToHeight:0,scale:100};
 ws['!printOptions']={horizontalCentered:true};
 ws['!merges']=[
 {s:{r:1,c:0},e:{r:1,c:4}},{s:{r:1,c:5},e:{r:1,c:14}},{s:{r:1,c:15},e:{r:1,c:19}},
 {s:{r:2,c:0},e:{r:2,c:6}},{s:{r:2,c:7},e:{r:2,c:10}},{s:{r:2,c:11},e:{r:2,c:13}},{s:{r:2,c:14},e:{r:2,c:15}},{s:{r:2,c:16},e:{r:2,c:19}},
 {s:{r:3,c:0},e:{r:3,c:10}},{s:{r:3,c:11},e:{r:3,c:19}},
 {s:{r:4,c:0},e:{r:6,c:0}},{s:{r:4,c:1},e:{r:6,c:1}},{s:{r:4,c:2},e:{r:6,c:2}},{s:{r:4,c:3},e:{r:6,c:3}},
 {s:{r:4,c:4},e:{r:4,c:9}},{s:{r:4,c:10},e:{r:4,c:14}},{s:{r:4,c:15},e:{r:4,c:19}},
 {s:{r:5,c:5},e:{r:5,c:7}},{s:{r:5,c:8},e:{r:5,c:9}},{s:{r:5,c:11},e:{r:5,c:13}},{s:{r:5,c:16},e:{r:5,c:18}},
 {s:{r:footer,c:4},e:{r:footer,c:9}},{s:{r:footer,c:10},e:{r:footer,c:14}},{s:{r:footer,c:15},e:{r:footer,c:19}},
 {s:{r:footer+1,c:4},e:{r:footer+1,c:9}},{s:{r:footer+1,c:10},e:{r:footer+1,c:14}},{s:{r:footer+1,c:15},e:{r:footer+1,c:19}},
 {s:{r:footer+2,c:4},e:{r:footer+2,c:9}},{s:{r:footer+2,c:10},e:{r:footer+2,c:14}},{s:{r:footer+2,c:15},e:{r:footer+2,c:19}}
 ];
 const border={top:{style:"thin",color:{rgb:"000000"}},bottom:{style:"thin",color:{rgb:"000000"}},left:{style:"thin",color:{rgb:"000000"}},right:{style:"thin",color:{rgb:"000000"}}};
 const setStyle=(r1,c1,r2,c2,style)=>{for(let r=r1;r<=r2;r++)for(let col=c1;col<=c2;col++){const ref=XLSX.utils.encode_cell({r,c:col});if(!ws[ref])ws[ref]={t:'s',v:''};ws[ref].s={...(ws[ref].s||{}),...style,border:style.border||border};}};
 const normal={font:{name:"Arial",sz:10,color:{rgb:"000000"}},fill:{fgColor:{rgb:"FFFFFF"}},alignment:{vertical:"center"},border};
 setStyle(1,0,3,19,normal);
 setStyle(1,0,1,4,{font:{name:"Arial",sz:10,color:{rgb:"000000"}},alignment:{horizontal:"left",vertical:"center"},border});
 setStyle(1,5,1,14,{font:{name:"Arial",sz:10,color:{rgb:"000000"}},alignment:{horizontal:"center",vertical:"center"},border});
 setStyle(4,0,6,19,{font:{name:"Arial",sz:10,color:{rgb:"000000"}},alignment:{horizontal:"center",vertical:"bottom",wrapText:true},border});
 if(students.length){setStyle(7,0,footer-1,19,{font:{name:"Arial",sz:10,color:{rgb:"000000"}},alignment:{vertical:"bottom",horizontal:"center"},border});setStyle(7,1,footer-1,3,{alignment:{vertical:"bottom",horizontal:"left"},border});}
 setStyle(footer,4,footer+2,19,{font:{name:"Arial",sz:10,color:{rgb:"000000"}},alignment:{vertical:"bottom",horizontal:"left"},border});
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Acta examen final');
 XLSX.writeFile(wb,'Acta_Examen_Final_'+(asig()?.nombre||'asignatura').replace(/[^a-z0-9]+/gi,'_')+'.xlsx');
}
function exportTranscriptPdf(){
 const t=S.transcript;
 if(!t?.estudiante||!Array.isArray(t.asignaturas)){toast('Primero consulta el expediente del estudiante.');return;}
 const subjects=t.asignaturas;
 const body='<header><img src="'+esc(C.logo)+'" alt="Logo STBCOr"><div><h1>Seminario Teológico Bautista de Cuba Oriental</h1><p>Certificación académica oficial de calificaciones</p></div></header>'+
 '<div class="meta"><div><b>Estudiante:</b> '+esc(t.estudiante.nombre)+'</div><div><b>Grupo:</b> '+esc(t.estudiante.grupo||'—')+'</div><div><b>Programa:</b> '+esc(t.estudiante.programa||'—')+'</div><div><b>Fecha de emisión:</b> '+new Date().toLocaleDateString('es')+'</div></div>'+
 (subjects.length?subjects.map(a=>{const evaluations=Array.isArray(a.evaluaciones)?a.evaluaciones.filter(e=>!/^examen\s+final$/i.test(String(e.titulo||'').trim())):[];const finalRow='<tr><td>Examen final</td><td>'+(a.notaExamenFinal==null?'No registrado':Number(a.notaExamenFinal).toFixed(2))+'</td><td>—</td><td>—</td></tr>';return '<h2>'+esc(a.asignatura)+'</h2><p><b>Promedio acumulado:</b> '+Number(a.notaCurso||0).toFixed(2)+'/100 · <b>Nota final del curso:</b> '+(a.notaCursoRegistrada==null?'Pendiente de cierre':Number(a.notaCursoRegistrada).toFixed(2)+'/100')+'</p><p class="muted">Convocatoria: '+(a.convocatoria||'—')+' · Fecha del examen: '+(a.fechaExamen?esc(a.fechaExamen):'—')+'</p><table><thead><tr><th>Evaluación</th><th>Nota</th><th>Puntos aportados</th><th>Peso</th></tr></thead><tbody>'+(evaluations.map(e=>'<tr><td>'+esc(e.titulo)+'</td><td>'+(e.nota==null?'—':Number(e.nota).toFixed(2))+'</td><td>'+Number(e.puntos||0).toFixed(2)+'</td><td>'+Number(e.peso||0).toFixed(2)+'</td></tr>').join('')+finalRow)+'</tbody></table>';}).join(''):'<p class="empty">No hay asignaturas cursadas registradas para este estudiante.</p>')+
 '<div class="sign"><div>Secretaría Académica</div><div>Dirección</div></div>';
 printDocument('Certificación de notas · '+t.estudiante.nombre,body);
}

/* ---------- arranque ---------- */
boot();
})();

