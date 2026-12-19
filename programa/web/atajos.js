// Atajos de teclado: una letra por sección. Se pueden apagar en Ajustes.
export const atajosActivos = () => localStorage.getItem('atajos') !== 'no';

export function ponerAtajos(activos) {
  localStorage.setItem('atajos', activos ? 'si' : 'no');
  document.documentElement.classList.toggle('atajos-apagados', !activos);
}
