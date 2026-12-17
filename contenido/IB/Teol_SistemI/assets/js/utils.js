/* ============================================================
   utils.js — Helpers compartidos del curso
   Curso: Teología Sistemática I (2026)
   ============================================================ */
(function (global) {
  "use strict";

  /** Normaliza texto: minúsculas, sin acentos, sin espacios redundantes. */
  function normalize(texto) {
    return String(texto || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[´`¨^]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /** Mezcla un array (Fisher-Yates) sin mutar el original. */
  function shuffle(arr) {
    var copia = arr.slice();
    for (var i = copia.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copia[i];
      copia[i] = copia[j];
      copia[j] = tmp;
    }
    return copia;
  }

  /** Escapa HTML para insertar texto de forma segura. */
  function escapeHtml(texto) {
    return String(texto || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Enlaza dos listas en pares aleatorios (para matching). */
  function emparejarAleatorio(listaA, listaB) {
    var ids = listaA.map(function (_, i) { return i; });
    var mezcla = shuffle(ids);
    return listaA.map(function (a, i) {
      return { a: a, b: listaB[mezcla[i]], idOriginal: i, idAsignado: mezcla[i] };
    });
  }

  /** Lee un valor seguro de localStorage (devuelve null si falla). */
  function lsGet(clave) {
    try { return global.localStorage.getItem(clave); } catch (e) { return null; }
  }

  /** Escribe en localStorage de forma segura (modo privado, iframe). */
  function lsSet(clave, valor) {
    try { global.localStorage.setItem(clave, valor); return true; } catch (e) { return false; }
  }

  global.TS1Utils = {
    normalize: normalize,
    shuffle: shuffle,
    escapeHtml: escapeHtml,
    emparejarAleatorio: emparejarAleatorio,
    lsGet: lsGet,
    lsSet: lsSet
  };
})(window);
