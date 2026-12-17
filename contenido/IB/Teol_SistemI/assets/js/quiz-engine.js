/* ============================================================
   quiz-engine.js — Motor reutilizable de quizzes autocorregibles
   Curso: Teología Sistemática I (2026)

   Uso (en una lección):
     <div id="quiz"></div>
     <script src="../assets/js/quiz-engine.js"></script>
     <script>
       QuizEngine.render(document.getElementById("quiz"), preguntas);
     </script>
   Pregunta: { q, opciones: [..], correcta: índice, feedback: "..." }
   ============================================================ */
(function (global) {
  "use strict";

  function crearElemento(tag, clases, texto) {
    var el = document.createElement(tag);
    if (clases) el.className = clases;
    if (texto !== undefined && texto !== null) el.textContent = texto;
    return el;
  }

  /**
   * Renderiza un quiz autocorregible dentro de un contenedor.
   * Feedback inmediato al elegir una opción; puntuación final.
   */
  function render(contenedor, preguntas) {
    if (!contenedor) return;
    var total = preguntas.length;
    var respondidas = 0;
    var correctas = 0;
    var resultado = crearElemento("div", "quiz-resultado");
    resultado.setAttribute("role", "status");
    resultado.setAttribute("aria-live", "polite");
    resultado.hidden = true;
    contenedor.appendChild(resultado);

    preguntas.forEach(function (preg, idx) {
      var item = crearElemento("div", "q-item");
      var fieldset = crearElemento("fieldset");
      var legend = crearElemento("legend", null, (idx + 1) + ". " + preg.q);
      fieldset.appendChild(legend);

      var feedback = crearElemento("div", "q-feedback");
      feedback.setAttribute("aria-live", "polite");
      feedback.hidden = true;

      var opciones = preg.opciones.map(function (texto, i) { return { texto: texto, i: i }; });
      // Mezclar el orden de presentación manteniendo la respuesta correcta
      var mezcla = global.TS1Utils ? global.TS1Utils.shuffle(opciones) : opciones;

      mezcla.forEach(function (op) {
        var etiqueta = crearElemento("label", "op");
        var radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "q" + idx;
        radio.value = String(op.i);
        etiqueta.appendChild(radio);
        etiqueta.appendChild(document.createTextNode(op.texto));
        radio.addEventListener("change", function () {
          if (item.dataset.resuelta) return;
          item.dataset.resuelta = "1";
          respondidas++;
          var acierto = op.i === preg.correcta;
          if (acierto) correctas++;
          // Marcar la correcta y, si procede, la elegida incorrecta
          fieldset.querySelectorAll(".op").forEach(function (l) {
            var input = l.querySelector("input");
            var esCorrecta = Number(input.value) === preg.correcta;
            input.disabled = true;
            if (esCorrecta) l.classList.add("correcta");
            else if (input.checked) l.classList.add("incorrecta");
          });
          feedback.hidden = false;
          feedback.className = "q-feedback " + (acierto ? "ok" : "mal");
          feedback.textContent = (acierto ? "Correcto. " : "Incorrecto. ") + (preg.feedback || "");
          if (respondidas === total) {
            var pct = Math.round((correctas / total) * 100);
            var msg = pct >= 80 ? "¡Excelente trabajo!"
                    : pct >= 60 ? "Buen trabajo: repasa lo marcado en rojo."
                                : "Te recomendamos volver a leer la lección.";
            resultado.hidden = false;
            resultado.textContent = "Puntuación: " + correctas + " de " + total + " (" + pct + "%). " + msg;
          }
        });
        fieldset.appendChild(etiqueta);
      });

      fieldset.appendChild(feedback);
      item.appendChild(fieldset);
      contenedor.appendChild(item);
    });

    // Botón reintentar (recarga el quiz limpio)
    var acciones = crearElemento("div");
    acciones.style.textAlign = "center";
    acciones.style.marginTop = "0.8em";
    var btn = crearElemento("button", "boton secundario", "Reintentar cuestionario");
    btn.type = "button";
    btn.addEventListener("click", function () {
      contenedor.innerHTML = "";
      render(contenedor, preguntas);
    });
    acciones.appendChild(btn);
    contenedor.appendChild(acciones);
  }

  global.QuizEngine = { render: render };
})(window);
