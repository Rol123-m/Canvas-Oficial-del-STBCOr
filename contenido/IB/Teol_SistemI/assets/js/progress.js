/* ============================================================
   progress.js — Progreso de lecciones en localStorage
   Curso: Teología Sistemática I (2026)

   Claves: "ts1:leccion-N:completed" = "true"
   Evento para la plataforma LMS (opcional de escuchar):
     window.addEventListener('lesson:completed', function (e) {
       console.log("Lección completada:", e.detail.id);
     });
   ============================================================ */
(function (global) {
  "use strict";

  var CLAVE_PREFIX = "ts1:leccion-";

  function clave(id) { return CLAVE_PREFIX + id + ":completed"; }

  /** Marca la lección como completada y dispara el evento lesson:completed. */
  function markCompleted(id) {
    var guardado = false;
    try {
      global.localStorage.setItem(clave(id), "true");
      guardado = true;
    } catch (e) { /* modo privado: sin localStorage */ }
    global.dispatchEvent(new CustomEvent("lesson:completed", {
      detail: { id: id, completedAt: new Date().toISOString() }
    }));
    return guardado;
  }

  /** Indica si la lección ya está marcada como completada. */
  function isCompleted(id) {
    try { return global.localStorage.getItem(clave(id)) === "true"; }
    catch (e) { return false; }
  }

  /**
   * Conecta un botón "Marcar como completada" con la lección indicada.
   * idLeccion: número de lección (1-12).
   */
  function bindCompleteButton(boton, idLeccion) {
    if (!boton) return;
    var actualizar = function () {
      var hecho = isCompleted(idLeccion);
      boton.setAttribute("aria-pressed", hecho ? "true" : "false");
      boton.textContent = hecho ? "Lección completada" : "Marcar como completada";
    };
    actualizar();
    boton.addEventListener("click", function () {
      var yaHecho = isCompleted(idLeccion);
      if (yaHecho) {
        try { global.localStorage.removeItem(clave(idLeccion)); } catch (e) {}
        boton.setAttribute("aria-pressed", "false");
        boton.textContent = "Marcar como completada";
        global.dispatchEvent(new CustomEvent("lesson:uncompleted", { detail: { id: idLeccion } }));
      } else {
        var ok = markCompleted(idLeccion);
        boton.setAttribute("aria-pressed", "true");
        boton.textContent = "Lección completada";
        var estado = boton.parentElement.querySelector(".estado-guardado");
        if (estado) {
          estado.textContent = ok
            ? "Progreso guardado en este navegador."
            : "Lección registrada (el navegador no permite guardar en este modo).";
        }
      }
    });
  }

  global.TS1Progress = {
    markCompleted: markCompleted,
    isCompleted: isCompleted,
    bindCompleteButton: bindCompleteButton
  };
})(window);
