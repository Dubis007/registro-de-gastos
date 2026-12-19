// Aplica la claridad e intensidad guardadas antes de pintar la página, para que no destelle.
(function () {
  try {
    var a = JSON.parse(localStorage.getItem('apariencia') || 'null');
    if (!a) return;
    var raiz = document.documentElement.style;
    if (typeof a.claridad === 'number') raiz.setProperty('--claridad', String(a.claridad));
    if (typeof a.intensidad === 'number') raiz.setProperty('--intensidad', String(a.intensidad));
  } catch (e) {
    /* sin preferencias guardadas */
  }
})();
