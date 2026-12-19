// Cierre del día: comparar lo registrado con lo que realmente hay en cada cuenta.
import { h, icono, vaciar, avisar, campoMonto, leerMonto, ponerMonto, confirmar } from '../ui.js';
import { estado, api, categoriaPorClave } from '../estado.js';
import { reemplazarConsulta } from '../ruta.js';
import * as L from '../logica.js';

const mayuscula = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : t);
const esFecha = (f) => /^\d{4}-\d{2}-\d{2}$/.test(f ?? '');

function textoRegistro(fila) {
  const c = fila.cuenta;
  if (!fila.activa) return `Empieza el ${L.fechaCorta(c.inicio)}`;
  if (fila.sinInicial) return 'Sin saldo de partida';
  if (c.tipo !== 'credito') return L.pesos(fila.registro);
  return fila.registro > 0 ? `A favor ${L.pesos(fila.registro)}` : `Debe ${L.pesos(-fila.registro)}`;
}

function textoDiferencia(c, dif) {
  if (dif === 0) return null;
  if (c.tipo === 'credito') return dif < 0 ? `Debe ${L.pesos(-dif)} más de lo registrado` : `Debe ${L.pesos(dif)} menos de lo registrado`;
  return dif < 0 ? `Hay ${L.pesos(-dif)} menos de lo registrado` : `Hay ${L.pesos(dif)} más de lo registrado`;
}

export default {
  render(main, ruta) {
    const hoy = L.hoyISO();
    let fecha = esFecha(ruta.params.get('fecha')) ? ruta.params.get('fecha') : hoy;
    const contenido = h('div');
    const historial = h('div');
    const fechaInput = h('input', { type: 'date', id: 'cierre-fecha', value: fecha, max: '2100-12-31', min: '2000-01-01' });

    const ponerFecha = (f) => {
      if (!esFecha(f)) return;
      fecha = f;
      fechaInput.value = f;
      reemplazarConsulta('cierre', new URLSearchParams(f === hoy ? '' : `fecha=${f}`));
      pintar();
    };
    fechaInput.addEventListener('change', () => ponerFecha(fechaInput.value));

    function pintar() {
      const d = estado.datos;
      const filas = L.cierreDelDia(d, fecha);
      const controles = [];
      const cuerpo = filas.map((fila) => {
        const c = fila.cuenta;
        const credito = c.tipo === 'credito';
        const celdaDif = h('td', { 'aria-live': 'polite' });
        const accion = h('select', { 'aria-label': `Qué hacer con la diferencia de ${c.nombre}`, hidden: true },
          h('option', { value: 'otros' }, 'Registrarla en Otros, por revisar'),
          h('option', { value: 'solo' }, 'Solo guardar el cierre'),
          h('option', { value: 'inicial' }, 'Corregir el saldo de partida (cambia todos los días)'));
        if (!fila.activa) {
          return h('tr', null, h('th', { scope: 'row' }, c.nombre), h('td', { class: 'suave' }, textoRegistro(fila)), h('td'), h('td'), h('td'));
        }
        const previo = fila.cierre ? (credito ? -fila.cierre.saldo_real : fila.cierre.saldo_real) : null;
        const caja = campoMonto({ valor: previo, pequeno: true, etiqueta: credito ? `Deuda real de ${c.nombre}` : `Saldo real de ${c.nombre}`, enter: 'done' });
        const input = caja.querySelector('input');
        input.dataset.foco = `cierre-${c.id}`;
        const actualizarDif = () => {
          const v = leerMonto(input);
          if (v == null) {
            vaciar(celdaDif);
            accion.hidden = true;
            return;
          }
          const real = credito ? -v : v;
          if (fila.sinInicial) {
            vaciar(celdaDif, h('span', { class: 'suave' }, 'Será el saldo de partida'));
            accion.hidden = true;
            return;
          }
          const dif = real - fila.registro;
          const texto = textoDiferencia(c, dif);
          vaciar(celdaDif, texto
            ? h('span', { class: 'cuadra no' }, icono('alerta', { tam: 16 }), texto)
            : h('span', { class: 'cuadra si' }, icono('check', { tam: 16 }), 'Cuadra'));
          accion.hidden = !texto;
        };
        // Una cuenta que ya tenía cierre solo se vuelve a guardar si usted cambia algo en su fila.
        const control = { fila, input, accion, credito, tocado: !fila.cierre };
        input.addEventListener('input', () => { control.tocado = true; actualizarDif(); });
        accion.addEventListener('change', () => { control.tocado = true; });
        actualizarDif();
        controles.push(control);
        const igual = fila.sinInicial ? null : h('button', {
          type: 'button', class: 'icono-boton', title: 'Igual a lo registrado', 'aria-label': `Poner lo registrado en ${c.nombre}`,
          onclick: () => {
            ponerMonto(input, credito ? L.deudaDe(fila.registro) : fila.registro);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
          },
        }, icono('check', { tam: 18 }));
        const quitar = fila.cierre ? h('button', {
          type: 'button', class: 'icono-boton', 'aria-label': `Quitar el cierre guardado de ${c.nombre}`,
          onclick: async () => {
            const ok = await confirmar({ titulo: '¿Quitar este cierre?', mensaje: `Se borra el saldo real anotado de ${c.nombre} para el ${L.fechaLarga(fecha)}. Los movimientos no cambian.`, aceptar: 'Quitar', peligro: true });
            if (!ok) return;
            try {
              await api('DELETE', `cierres/${fila.cierre.id}`);
              avisar('Cierre quitado.');
            } catch (e) {
              avisar(e.message, { tipo: 'error' });
            }
          },
        }, icono('borrar', { tam: 18 })) : null;
        return h('tr', null,
          h('th', { scope: 'row' }, c.nombre, credito ? h('span', { class: 'ayuda' }, h('br'), 'Escriba la deuda') : null),
          h('td', { class: 'monto' }, textoRegistro(fila)),
          h('td', null, h('div', { class: 'fecha-botones' }, caja, igual)),
          celdaDif,
          h('td', null, accion, quitar));
      });

      const guardar = h('button', { type: 'submit', class: 'boton primario', id: 'cierre-guardar' }, icono('check', { tam: 18 }), 'Guardar cierre');
      const form = h('form', { novalidate: true, 'aria-labelledby': 'cierre-titulo' },
        h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla cierre-tabla' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Cuenta'), h('th', { scope: 'col', class: 'monto' }, 'Según el registro'),
            h('th', { scope: 'col' }, 'Saldo real'), h('th', { scope: 'col' }, 'Diferencia'), h('th', { scope: 'col' }, 'Qué hacer'))),
          h('tbody', null, cuerpo))),
        h('div', { class: 'form-pie seccion' }, guardar,
          h('p', { class: 'ayuda' }, 'Solo se guardan las cuentas en las que escribió o cambió algo.')));

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ops = [];
        let diferencias = 0;
        let iniciales = 0;
        for (const { fila, input, accion, credito, tocado } of controles) {
          const v = leerMonto(input);
          if (v == null || !tocado) continue;
          const c = fila.cuenta;
          const real = credito ? -v : v;
          if (fila.sinInicial) {
            ops.push({ op: 'actualizar', entidad: 'cuentas', id: c.id, datos: { saldo_inicial: real - fila.registro } });
            iniciales += 1;
          } else {
            const dif = real - fila.registro;
            if (dif !== 0 && accion.value === 'otros') {
              const tipo = dif < 0 ? 'gasto' : 'ingreso';
              ops.push({
                op: 'crear_movimiento',
                datos: {
                  tipo, fecha, monto: Math.abs(dif), cuenta_id: c.id, categoria_id: categoriaPorClave(tipo, 'otros')?.id,
                  detalle: `Diferencia en el cierre de ${c.nombre}`,
                  comentario: `Según el registro: ${textoRegistro(fila)}. Real: ${credito ? `debe ${L.pesos(v)}` : L.pesos(v)}. Falta averiguar qué fue.`,
                  revisar: true,
                },
              });
              diferencias += 1;
            } else if (dif !== 0 && accion.value === 'inicial') {
              ops.push({ op: 'actualizar', entidad: 'cuentas', id: c.id, datos: { saldo_inicial: (c.saldo_inicial ?? 0) + dif } });
            }
          }
          ops.push({ op: 'guardar_cierre', datos: { fecha, cuenta_id: c.id, saldo_real: real, nota: fila.cierre?.nota ?? '' } });
        }
        if (!ops.length) {
          avisar(controles.some((x) => x.fila.cierre)
            ? 'No hay nada nuevo para guardar: escriba o corrija el saldo real de alguna cuenta.'
            : 'Escriba el saldo real de al menos una cuenta.', { tipo: 'error' });
          controles[0]?.input.focus();
          return;
        }
        guardar.setAttribute('aria-disabled', 'true');
        try {
          await api('POST', 'lote', { operaciones: ops });
          const partes = ['Cierre guardado.'];
          if (iniciales) partes.push(`${iniciales === 1 ? 'Quedó el saldo de partida de una cuenta' : `Quedaron los saldos de partida de ${iniciales} cuentas`}.`);
          if (diferencias) partes.push(`${diferencias === 1 ? 'Se registró una diferencia' : `Se registraron ${diferencias} diferencias`} en Otros, por revisar.`);
          avisar(partes.join(' '));
        } catch (err) {
          avisar(err.message, { tipo: 'error' });
        } finally {
          guardar.removeAttribute('aria-disabled');
        }
      });

      vaciar(contenido, h('section', { class: 'tarjeta' }, form));
      pintarHistorial();
    }

    function pintarHistorial() {
      const d = estado.datos;
      const dias = L.historialCierres(d, 31);
      if (!dias.length) {
        vaciar(historial);
        return;
      }
      const cuentas = d.cuentas.filter((c) => dias.some((x) => x.cuentas.has(c.id)));
      vaciar(historial, h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'historial-cierres' },
        h('h2', { id: 'historial-cierres' }, 'Cierres anteriores'),
        h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla historial-cierres' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Día'), cuentas.map((c) => h('th', { scope: 'col', class: 'monto' }, c.nombre)))),
          h('tbody', null, dias.map((dia) => h('tr', null,
            h('th', { scope: 'row' }, h('button', {
              type: 'button', class: 'enlace-boton', dataset: { foco: `dia-${dia.fecha}` },
              onclick: () => { ponerFecha(dia.fecha); fechaInput.focus(); },
            }, mayuscula(L.fechaLarga(dia.fecha)))),
            cuentas.map((c) => {
              const x = dia.cuentas.get(c.id);
              if (!x) return h('td', { class: 'monto suave' }, '—');
              if (x.diferencia === 0) return h('td', { class: 'monto' }, h('span', { class: 'cuadra si' }, icono('check', { tam: 16 }), h('span', { class: 'solo-lectores' }, 'Cuadra')));
              return h('td', { class: 'monto' }, h('span', { class: 'cuadra no' }, L.pesos(x.diferencia, { signo: true })));
            })))))),
        h('p', { class: 'ayuda' }, 'Un número indica cuánto había de más (+) o de menos (−) frente a lo registrado ese día.')));
    }

    vaciar(main,
      h('div', { class: 'cabecera' },
        h('h1', { id: 'cierre-titulo' }, 'Cierre del día'),
        h('div', { class: 'grupo mes-selector', role: 'group', 'aria-label': 'Día del cierre' },
          h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Día anterior', dataset: { foco: 'dia-anterior' }, onclick: () => ponerFecha(L.sumarDias(fecha, -1)) }, icono('izquierda')),
          h('label', { for: 'cierre-fecha', class: 'solo-lectores' }, 'Fecha del cierre'),
          fechaInput,
          h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Día siguiente', dataset: { foco: 'dia-siguiente' }, onclick: () => ponerFecha(L.sumarDias(fecha, 1)) }, icono('derecha')))),
      h('p', { class: 'suave' }, 'Al final del día, mire cuánto hay en cada cuenta (en la app del banco y en la billetera) y escríbalo. El programa le dice si cuadra con lo que registró.'),
      h('div', { class: 'seccion' }, contenido),
      historial);
    pintar();

    return {
      actualizar: () => {
        const foco = document.activeElement?.dataset?.foco ?? document.activeElement?.id;
        pintar();
        if (foco) (main.querySelector(`[data-foco="${CSS.escape(foco)}"]`) ?? document.getElementById(foco))?.focus({ preventScroll: true });
      },
    };
  },
};
