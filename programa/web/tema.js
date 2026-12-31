// Aplica tema, claridad e intensidad guardadas antes de pintar la página para evitar destellos (FOUC).
(function () {
  try {
    var a = JSON.parse(localStorage.getItem('apariencia') || 'null');
    if (!a) return;
    var raiz = document.documentElement.style;
    if (typeof a.claridad === 'number') raiz.setProperty('--claridad', String(a.claridad));
    if (typeof a.intensidad === 'number') raiz.setProperty('--intensidad', String(a.intensidad));
    var esquema = a.tema === 'oscuro' ? 'dark' : a.tema === 'claro' ? 'light' : 'light dark';
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', esquema);
    var temaMeta = document.querySelector('meta[name="theme-color"]');
    if (temaMeta) {
      var oscuro = a.tema === 'oscuro'
        || (a.tema !== 'claro' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      temaMeta.setAttribute('content', oscuro ? '#212522' : '#4f7565');
    }
  } catch (e) {
    /* sin preferencias guardadas */
  }
})();
