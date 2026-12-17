# MANIFEST — Recursos didácticos de Teología Sistemática I

**Autor:** Curso Teología Sistemática I · **Año:** 2026 · **Licencia:** uso educativo
**Destino:** integración en una plataforma LMS existente (Moodle, WordPress/LMS, Google Classroom, etc.). Este paquete **no** incluye landing, dashboard ni menú de navegación: cada recurso es autocontenido y la plataforma gestiona la navegación.

## 1. Descripción del paquete

- **12 lecciones HTML** (lecciones/) con objetivo, tiempo estimado, cajas didácticas (.box-definicion, .box-nota, .box-advertencia, .box-herejia, .box-clave), citas bíblicas, tooltips de glosario (CSS puro), SVG del Escudo de la Trinidad en la lección 12, cuestionario de 5 preguntas autocorregible (quiz-engine.js) y botón «Marcar como completada» (localStorage + evento `lesson:completed`).
- **13 actividades HTML totalmente autocontenidas** (actividades/) con CSS y JS embebidos: funcionan abiertas directamente o incrustadas en un iframe.
- **16 presentaciones PPTX** (presentaciones/): 12 de lección (10-15 diapositivas), 1 de bienvenida y 3 de repaso (16-18 diapositivas). Todas con notas del presentador.
- **1 documento DOCX** (examenes/) con Parcial 1, Parcial 2 y Examen Final, claves de respuesta, pautas, rúbricas y baremo en secciones «PARA EL DOCENTE».
- **Datos JSON** (datos/): banco de preguntas, glosario (45 términos) y mapa lección ↔ actividades ↔ PPTX ↔ examen.
- **Assets compartidos** (assets/): base.css, lesson.css, activity.css, quiz-engine.js, progress.js, utils.js y el SVG del escudo.

## 2. Árbol de carpetas

```
Recursos_Teologia_Sistematica_I/
├── MANIFEST.md
├── MANIFEST.html
├── assets/
│   ├── css/
│   │   ├── activity.css
│   │   ├── base.css
│   │   └── lesson.css
│   ├── js/
│   │   ├── progress.js
│   │   ├── quiz-engine.js
│   │   └── utils.js
│   ├── img/
│   │   ├── escudo-trinidad.svg
│   │   └── favicon.svg
│   ├── fonts/
│   │   └── (vacío — las fuentes se cargan por CDN con fallback del sistema)
├── datos/
│   ├── glosario.json
│   ├── mapa-lecciones.json
│   └── preguntas-quiz.json
├── examenes/
│   └── Examenes_Teologia_Sistematica_I.docx
├── lecciones/
│   ├── leccion-01-introduccion-doctrina.html
│   ├── leccion-02-importancia-estudio-doctrinal.html
│   ├── leccion-03-revelacion-general-especial.html
│   ├── leccion-04-inspiracion.html
│   ├── leccion-05-doctrinas-fundamentales-no-fundamentales.html
│   ├── leccion-06-escrituras-fuente-norma-fe.html
│   ├── leccion-07-objeciones-inspiracion-parte1.html
│   ├── leccion-08-objeciones-inspiracion-parte2.html
│   ├── leccion-09-rechazamiento-autoridad-escrituras.html
│   ├── leccion-10-doctrina-dios-existencia.html
│   ├── leccion-11-naturaleza-dios-atributos.html
│   └── leccion-12-santisima-trinidad.html
├── actividades/
│   ├── arbol-decision-fundamental.html
│   ├── buscador-pasajes-biblicos.html
│   ├── comparador-herejias.html
│   ├── drag-drop-ordenes-doctrinales.html
│   ├── escudo-trinidad-interactivo.html
│   ├── estudio-caso-inspiracion.html
│   ├── fill-blanks-inspiracion.html
│   ├── flashcards-atributos.html
│   ├── linea-tiempo-revelacion.html
│   ├── mapa-mental-atributos.html
│   ├── matching-argumentos-existencia.html
│   ├── quiz-opcion-multiple.html
│   └── verdadero-falso-feedback.html
├── presentaciones/
│   ├── 00-bienvenida-syllabus.pptx
│   ├── 01-leccion-introduccion.pptx
│   ├── 02-leccion-importancia.pptx
│   ├── 03-leccion-revelacion.pptx
│   ├── 04-leccion-inspiracion.pptx
│   ├── 05-leccion-fundamentales.pptx
│   ├── 06-leccion-escrituras-norma.pptx
│   ├── 07-leccion-objeciones-parte1.pptx
│   ├── 08-leccion-objeciones-parte2.pptx
│   ├── 09-leccion-rechazamiento-autoridad.pptx
│   ├── 10-leccion-dios-existencia.pptx
│   ├── 11-leccion-dios-atributos.pptx
│   ├── 12-leccion-trinidad.pptx
│   ├── repaso-final.pptx
│   ├── repaso-parcial-1.pptx
│   └── repaso-parcial-2.pptx
```

## 3. Tabla completa de archivos

| Ruta | Tipo | Descripción | Lección asociada | Cómo integrar |
|---|---|---|---|---|
| `actividades/arbol-decision-fundamental.html` | Actividad HTML | Árbol de decisión: ¿es doctrina fundamental? con resultado y ejemplos. | Lección 5 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/buscador-pasajes-biblicos.html` | Actividad HTML | Buscador de los pasajes bíblicos del curso; filtros por libro y tema; enlace a BibleGateway. | Lección 1-12 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/comparador-herejias.html` | Actividad HTML | Tabla dinámica: modalismo, triteísmo, arrianismo y parcialismo vs. ortodoxia; filtros. | Lección 12 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/drag-drop-ordenes-doctrinales.html` | Actividad HTML | Arrastrar 12 doctrinas a los tres órdenes doctrinales; ratón y táctil (pointer events). | Lección 5 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/escudo-trinidad-interactivo.html` | Actividad HTML | Escudo de la Trinidad por zonas: qué afirma cada zona y qué herejía evita; resumen del Credo de Atanasio. | Lección 12 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/estudio-caso-inspiracion.html` | Actividad HTML | Caso «un amigo niega la inspiración»; respuesta con rúbrica de autoevaluación; guarda borrador. | Lección 4, 7-9 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/fill-blanks-inspiracion.html` | Actividad HTML | Texto con 10 espacios sobre la inspiración; validación sin acentos ni mayúsculas; pistas. | Lección 4 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/flashcards-atributos.html` | Actividad HTML | Tarjetas volteables (3D) con 22 atributos de Dios; conteo de aciertos y fallos; mezcla. | Lección 11 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/linea-tiempo-revelacion.html` | Actividad HTML | Línea de tiempo interactiva: creación → Moisés → profetas → Cristo → apóstoles → canon → preservación. | Lección 3 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/mapa-mental-atributos.html` | Actividad HTML | Mapa mental colapsable de perfecciones naturales y morales, con buscador. | Lección 11 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/matching-argumentos-existencia.html` | Actividad HTML | Emparejar los 6 argumentos de la existencia de Dios con su definición. | Lección 10 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/quiz-opcion-multiple.html` | Actividad HTML | Quiz de 10 preguntas al azar de un banco de 32; barra de progreso y puntuación final. | Lección 1-12 | iframe (autocontenida; sin dependencias de assets) |
| `actividades/verdadero-falso-feedback.html` | Actividad HTML | 15 afirmaciones V/F con explicación inmediata y puntuación final. | Lección 1-12 | iframe (autocontenida; sin dependencias de assets) |
| `assets/css/activity.css` | CSS compartido | Lenguaje visual de las actividades (referencia para actividades personalizadas; las 13 actividades incluidas llevan el CSS embebido). | Transversal | Opcional |
| `assets/css/base.css` | CSS compartido | Reset, variables de la paleta y tipografía del curso (Merriweather + Inter). | Transversal | Subida junto con las lecciones (ruta relativa ../assets/) |
| `assets/css/lesson.css` | CSS compartido | Estilos de las páginas de lección: encabezado, cajas didácticas, cuestionario y pie. | Transversal | Subida junto con las lecciones |
| `assets/img/escudo-trinidad.svg` | Imagen SVG | Escudo de la Santísima Trinidad (Padre, Hijo, Espíritu Santo y Dios). | Lección 12 | Subida de archivos / img |
| `assets/img/favicon.svg` | Imagen SVG | Favicon del curso (también embebido como data-URI en cada HTML). | Transversal | Opcional |
| `assets/js/progress.js` | JS compartido | Guarda el progreso (ts1:leccion-N:completed) y dispara el evento lesson:completed. | Transversal | Subida junto con las lecciones |
| `assets/js/quiz-engine.js` | JS compartido | Motor reutilizable de quizzes autocorregibles con retroalimentación inmediata. | Transversal | Subida junto con las lecciones |
| `assets/js/utils.js` | JS compartido | Helpers: normalize (sin acentos), shuffle, escapeHtml y acceso seguro a localStorage. | Transversal | Subida junto con las lecciones |
| `datos/glosario.json` | Datos JSON | Glosario de 45 términos con definición y lección de origen. | Transversal | Enlace o consumo por fetch (opcional) |
| `datos/mapa-lecciones.json` | Datos JSON | Relación lección ↔ actividades ↔ PPTX ↔ examen. | Transversal | Enlace o consumo por fetch (opcional) |
| `datos/preguntas-quiz.json` | Datos JSON | Banco de 32 preguntas de opción múltiple de todo el curso. | Transversal | Enlace o consumo por fetch (opcional) |
| `examenes/Examenes_Teologia_Sistematica_I.docx` | Documento Word | Parcial 1, Parcial 2 y Examen Final con claves, pautas, rúbricas y baremo (secciones PARA EL DOCENTE). | Transversal | Subida directa al LMS o descarga e impresión |
| `lecciones/leccion-01-introduccion-doctrina.html` | Lección HTML | Lección 1: Introducción: ¿Qué es la doctrina?. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 1 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-02-importancia-estudio-doctrinal.html` | Lección HTML | Lección 2: La importancia del estudio de las doctrinas bíblicas. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 2 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-03-revelacion-general-especial.html` | Lección HTML | Lección 3: El hecho de la revelación: general y especial. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 3 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-04-inspiracion.html` | Lección HTML | Lección 4: La inspiración de las Escrituras. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 4 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-05-doctrinas-fundamentales-no-fundamentales.html` | Lección HTML | Lección 5: Doctrinas fundamentales y no fundamentales. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 5 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-06-escrituras-fuente-norma-fe.html` | Lección HTML | Lección 6: Las Sagradas Escrituras: única fuente y norma de la fe. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 6 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-07-objeciones-inspiracion-parte1.html` | Lección HTML | Lección 7: Objeciones a la doctrina de la inspiración (Parte 1). Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 7 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-08-objeciones-inspiracion-parte2.html` | Lección HTML | Lección 8: Objeciones a la doctrina de la inspiración (Parte 2). Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 8 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-09-rechazamiento-autoridad-escrituras.html` | Lección HTML | Lección 9: El rechazamiento de la inspiración y la autoridad divina de las Escrituras. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 9 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-10-doctrina-dios-existencia.html` | Lección HTML | Lección 10: La doctrina de Dios: su existencia. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 10 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-11-naturaleza-dios-atributos.html` | Lección HTML | Lección 11: La naturaleza de Dios: esencia y atributos. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 11 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `lecciones/leccion-12-santisima-trinidad.html` | Lección HTML | Lección 12: La Santísima Trinidad. Con objetivo, tiempo estimado, cajas didácticas, citas bíblicas, tooltips de glosario y cuestionario autocorregible de 5 preguntas. | Lección 12 | iframe (allow-scripts allow-same-origin allow-downloads; allowfullscreen) |
| `presentaciones/00-bienvenida-syllabus.pptx` | Presentación PPTX | Programa del curso, metodología, evaluación y recursos del paquete. Notas del presentador incluidas. | Transversal | Subida directa al LMS — Presentación inicial del curso |
| `presentaciones/01-leccion-introduccion.pptx` | Presentación PPTX | Objetivos, significado de doctrina, emocionalismo, recorrido del curso. 10-15 diapositivas con notas del presentador. | Lección 1 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/02-leccion-importancia.pptx` | Presentación PPTX | Las cinco razones para estudiar doctrina con sus textos. 10-15 diapositivas con notas del presentador. | Lección 2 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/03-leccion-revelacion.pptx` | Presentación PPTX | Definición de revelación, canales general/especial y propósitos. 10-15 diapositivas con notas del presentador. | Lección 3 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/04-leccion-inspiracion.pptx` | Presentación PPTX | Teópneustos, definición de Ryrie, inspiración vs. revelación. 10-15 diapositivas con notas del presentador. | Lección 4 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/05-leccion-fundamentales.pptx` | Presentación PPTX | Fundamentales/no fundamentales y los tres órdenes doctrinales. 10-15 diapositivas con notas del presentador. | Lección 5 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/06-leccion-escrituras-norma.pptx` | Presentación PPTX | Formación y cierre del canon; única fuente y norma de la fe. 10-15 diapositivas con notas del presentador. | Lección 6 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/07-leccion-objeciones-parte1.pptx` | Presentación PPTX | Objeciones a-d contra la inspiración y sus respuestas. 10-15 diapositivas con notas del presentador. | Lección 7 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/08-leccion-objeciones-parte2.pptx` | Presentación PPTX | Objeciones e-h contra la inspiración y sus respuestas. 10-15 diapositivas con notas del presentador. | Lección 8 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/09-leccion-rechazamiento-autoridad.pptx` | Presentación PPTX | Consecuencias del rechazo y autoridad divina de las Escrituras. 10-15 diapositivas con notas del presentador. | Lección 9 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/10-leccion-dios-existencia.pptx` | Presentación PPTX | Teología, definiciones de Dios y los seis argumentos de existencia. 10-15 diapositivas con notas del presentador. | Lección 10 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/11-leccion-dios-atributos.pptx` | Presentación PPTX | Esencia, espiritualidad, personalidad y perfecciones naturales y morales. 10-15 diapositivas con notas del presentador. | Lección 11 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/12-leccion-trinidad.pptx` | Presentación PPTX | Trinidad: fundamentación bíblica, escudo, herejías y Credo de Atanasio. 10-15 diapositivas con notas del presentador. | Lección 12 | Subida directa al LMS (módulo de archivos o presentación) |
| `presentaciones/repaso-final.pptx` | Presentación PPTX | 16 diapositivas integradoras antes del Examen Final. Notas del presentador incluidas. | Transversal | Subida directa al LMS — Sesión previa al Examen Final |
| `presentaciones/repaso-parcial-1.pptx` | Presentación PPTX | 18 diapositivas de preguntas y respuestas para el Parcial 1 (lecciones 1-9). Notas del presentador incluidas. | Transversal | Subida directa al LMS — Sesión previa al Parcial 1 |
| `presentaciones/repaso-parcial-2.pptx` | Presentación PPTX | 18 diapositivas de preguntas y respuestas para el Parcial 2 (lecciones 10-12). Notas del presentador incluidas. | Transversal | Subida directa al LMS — Sesión previa al Parcial 2 |

## 4. Mapa lección → actividades → PPTX → examen

| N.º | Lección | HTML | Actividades | PPTX | Evaluación |
|---|---|---|---|---|---|
| 1 | Introducción: ¿Qué es la doctrina? | `leccion-01-introduccion-doctrina.html` | — · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `01-leccion-introduccion.pptx` | Parcial 1 + Final |
| 2 | La importancia del estudio de las doctrinas bíblicas | `leccion-02-importancia-estudio-doctrinal.html` | — · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `02-leccion-importancia.pptx` | Parcial 1 + Final |
| 3 | El hecho de la revelación: general y especial | `leccion-03-revelacion-general-especial.html` | `linea-tiempo-revelacion.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `03-leccion-revelacion.pptx` | Parcial 1 + Final |
| 4 | La inspiración de las Escrituras | `leccion-04-inspiracion.html` | `fill-blanks-inspiracion.html`, `estudio-caso-inspiracion.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `04-leccion-inspiracion.pptx` | Parcial 1 + Final |
| 5 | Doctrinas fundamentales y no fundamentales | `leccion-05-doctrinas-fundamentales-no-fundamentales.html` | `drag-drop-ordenes-doctrinales.html`, `arbol-decision-fundamental.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `05-leccion-fundamentales.pptx` | Parcial 1 + Final |
| 6 | Las Sagradas Escrituras: única fuente y norma de la fe | `leccion-06-escrituras-fuente-norma-fe.html` | — · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `06-leccion-escrituras-norma.pptx` | Parcial 1 + Final |
| 7 | Objeciones a la doctrina de la inspiración (Parte 1) | `leccion-07-objeciones-inspiracion-parte1.html` | `estudio-caso-inspiracion.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `07-leccion-objeciones-parte1.pptx` | Parcial 1 + Final |
| 8 | Objeciones a la doctrina de la inspiración (Parte 2) | `leccion-08-objeciones-inspiracion-parte2.html` | `estudio-caso-inspiracion.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `08-leccion-objeciones-parte2.pptx` | Parcial 1 + Final |
| 9 | El rechazamiento de la inspiración y la autoridad divina de las Escrituras | `leccion-09-rechazamiento-autoridad-escrituras.html` | — · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `09-leccion-rechazamiento-autoridad.pptx` | Parcial 1 + Final |
| 10 | La doctrina de Dios: su existencia | `leccion-10-doctrina-dios-existencia.html` | `matching-argumentos-existencia.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `10-leccion-dios-existencia.pptx` | Parcial 2 + Final |
| 11 | La naturaleza de Dios: esencia y atributos | `leccion-11-naturaleza-dios-atributos.html` | `flashcards-atributos.html`, `mapa-mental-atributos.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `11-leccion-dios-atributos.pptx` | Parcial 2 + Final |
| 12 | La Santísima Trinidad | `leccion-12-santisima-trinidad.html` | `escudo-trinidad-interactivo.html`, `comparador-herejias.html` · `quiz-opcion-multiple.html`, `verdadero-falso-feedback.html` (transversales) | `12-leccion-trinidad.pptx` | Parcial 2 + Final |

Presentaciones transversales: `00-bienvenida-syllabus.pptx` (inicio del curso), `repaso-parcial-1.pptx`, `repaso-parcial-2.pptx` y `repaso-final.pptx`.
Examen general: `examenes/Examenes_Teologia_Sistematica_I.docx` (los parciales cubren las lecciones 1-9 y 10-12; el final cubre todo el curso).

## 5. Instrucciones de integración en la plataforma

### 5.1 Incrustar lecciones y actividades (iframe)

Suba primero la carpeta completa (o úsela tal cual en un archivo ZIP del curso) para conservar las rutas relativas. Después incruste cada recurso:

```html
<iframe
  src="/contenido/IB/Teol_SistemI/lecciones/leccion-01-introduccion-doctrina.html"
  title="Lección 1 — Introducción: ¿Qué es la doctrina?"
  style="width:100%;height:1200px;border:0"
  sandbox="allow-scripts allow-same-origin allow-downloads"
  allowfullscreen></iframe>
```

- Para actividades, use el mismo patrón; mantienen el JavaScript embebido y usan la hoja compartida `assets/css/activity.css`; conserve la carpeta `assets/` y permita `allow-scripts`.
- La altura del iframe es libre; las páginas son responsive (puntos de corte 480/768/1024 px).
- Cada lección lleva un `<meta name="recurso-pptx" content="/contenido/IB/Teol_SistemI/presentaciones/…">` oculto que indica el PPTX asociado para el integrador.

### 5.2 Subir las presentaciones y el documento de exámenes

- **PPTX:** suba cada archivo como recurso o material del módulo correspondiente (Moodle: «Añadir actividad/recurso → Archivo»; WordPress/LMS: biblioteca de medios; Google Classroom: material adjunto).
- **DOCX:** suba `examenes/Examenes_Teologia_Sistematica_I.docx` y distribuya a los estudiantes solo las páginas de examen; las secciones «PARA EL DOCENTE» (claves, pautas, rúbricas y baremo) están al final de cada examen y no deben repartirse.

### 5.3 Escuchar el evento `lesson:completed` (opcional)

Cada lección guarda su estado en `localStorage` (clave `ts1:leccion-N:completed`) y dispara un evento global. Si la plataforma lo soporta, escúchelo en la página contenedora:

```html
<script>
  window.addEventListener('lesson:completed', function (e) {
    // e.detail.id = número de la lección completada (1-12)
    console.log('Lección completada:', e.detail.id, e.detail.completedAt);
    // Envíe el progreso a su backend o LMS si lo desea
  });
</script>
```

El botón de la lección usa `TS1Progress.bindCompleteButton(...)`, que también permite desmarcar la lección (evento `lesson:uncompleted`).

## 6. Requisitos

- Navegador moderno (Chrome, Edge, Firefox, Safari actualizados). Sin backend: todo funciona con `file://` o dentro de un iframe.
- `localStorage` es opcional: si el navegador o el modo privado lo bloquean, el contenido sigue funcionando (solo no se guarda el progreso).
- Conexión a internet recomendada (no obligatoria) para las fuentes de Google Fonts (Merriweather e Inter); hay alternativas del sistema (Georgia / seguras sans-serif) y las actividades nunca dependen de assets externos.
- Enlaces externos (BibleGateway) se abren en pestaña nueva.

## 7. Notas técnicas

- HTML5 semántico, CSS3 (variables, flexbox/grid) y JavaScript ES6 vanilla; sin frameworks obligatorios ni CDN de librerías.
- Accesibilidad WCAG AA: contraste verificado, foco visible, `aria-label`, `aria-live` en retroalimentaciones y navegación por teclado en el escudo y los emparejamientos.
- Nombres de archivo en kebab-case, sin acentos ni espacios; el ZIP conserva la estructura de carpetas.
- Metadatos de autor: «Curso Teología Sistematica I», 2026.

## 8. Créditos y licencia

Contenido didáctico elaborado a partir del documento del curso «Teología Sistemática I» (uso educativo). Las citas bíblicas corresponden a la versión Reina-Valera (los enlaces usan RVR1960 en BibleGateway). Puede adaptar, traducir y redistribuir este paquete dentro de su institución educativa manteniendo este crédito.
