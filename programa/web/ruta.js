// Rutas con el formato #/seccion/parte?filtro=valor
export function leerRuta() {
  const crudo = location.hash.replace(/^#\/?/, '');
  const i = crudo.indexOf('?');
  const camino = i >= 0 ? crudo.slice(0, i) : crudo;
  const consulta = i >= 0 ? crudo.slice(i + 1) : '';
  const partes = camino.split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  return { nombre: partes[0] || 'inicio', partes: partes.slice(1), params: new URLSearchParams(consulta), consulta };
}

// Cambia los filtros en la dirección sin volver a pintar la pantalla.
export function reemplazarConsulta(base, params) {
  const q = params.toString();
  history.replaceState(null, '', `#/${base}${q ? `?${q}` : ''}`);
}

export function irA(hash) {
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
