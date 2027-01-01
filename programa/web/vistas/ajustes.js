// Ajustes: metas, cuentas, categorías, gastos fijos, atajos, copias de seguridad y Excel.
import {
  h, icono, vaciar, avisar, abrirDialogo, confirmar, campo, campoMonto, leerMonto, grupoChips, mostrarError, limpiarError, limpiarErrores,
  enfocarCampo, opcionesSelect, uid,
} from '../ui.js';
import {
  estado, api, enviar, alCambiar, esModoServidor, construirRespaldo, descargarArchivo, marcaTiempoArchivo,
  nombreCuenta, nombreTipoCuenta, nombreCategoria, nombreSub,
} from '../estado.js';
import { exportarExcel } from '../exportar.js';
import { atajosActivos, ponerAtajos } from '../atajos.js';
import * as L from '../logica.js';

const COMPORTAMIENTOS = {
  banco: 'Dinero disponible (cuenta, ahorros, billetera)',
  efectivo: 'Efectivo (dinero en mano)',
  credito: 'Tarjeta de crédito (cupo, corte y cuotas)',
  inversion: 'Inversión o reserva aparte (fuera del disponible)',
};

function errorEn(cuerpo, e) {
  const zona = e.campo ? cuerpo.querySelector(`[data-campo="${CSS.escape(e.campo)}"]`) : null;
  if (zona) {
    mostrarError(zona, e.message);
    enfocarCampo(zona);
  } else {
    avisar(e.message, { tipo: 'error' });
  }
}

// --------------------------------------------------------- tipos de cuenta

export function dialogoTipoCuenta(tipoActual = null, { alGuardar } = {}) {
  const id = uid('tipo-cuenta');
  const enUso = tipoActual && estado.datos.cuentas.some((c) => c.tipo_id === tipoActual.id);
  const nombre = h('input', {
    type: 'text', id: `${id}-nombre`, name: 'nombre', maxlength: 40, required: true,
    autocomplete: 'off', value: tipoActual?.nombre ?? '',
  });
  nombre.addEventListener('input', () => limpiarError(nombre.closest('.campo')));
  const base = opcionesSelect(
    h('select', { id: `${id}-base`, name: 'base', disabled: !!enUso }),
    Object.entries(COMPORTAMIENTOS).map(([valor, texto]) => ({ valor, texto })),
    tipoActual?.base ?? 'banco',
  );
  const leer = () => JSON.stringify([nombre.value, base.value]);
  const original = leer();
  const cuerpo = h('div', { class: 'dialogo-campos' },
    campo({
      etiqueta: 'Nombre del tipo', id: `${id}-nombre`, control: nombre, campo: 'nombre',
      ayuda: 'Por ejemplo: Ahorros, Bolsillo, CDT, Billetera o Fondo.',
    }),
    campo({
      etiqueta: 'Cómo funciona', id: `${id}-base`, control: base, campo: 'base',
      ayuda: enUso
        ? 'No se puede cambiar porque ya hay cuentas usando este tipo. Sí puede cambiarle el nombre.'
        : 'Define si suma al dinero disponible, efectivo, deuda de tarjeta o reserva aparte.',
    }));
  const guardar = h('button', { type: 'submit', class: 'boton primario' }, tipoActual ? 'Guardar cambios' : 'Agregar tipo');
  const dlg = abrirDialogo({
    titulo: tipoActual ? `Editar «${tipoActual.nombre}»` : 'Nuevo tipo de cuenta',
    angosto: true, cuerpo, pie: [guardar],
    sucio: () => leer() !== original,
    alEnviar: async () => {
      limpiarErrores(cuerpo);
      const datos = { nombre: nombre.value.trim(), base: base.value };
      if (!datos.nombre) {
        mostrarError(nombre.closest('.campo'), 'Escriba el nombre del tipo.');
        nombre.focus();
        return;
      }
      guardar.setAttribute('aria-disabled', 'true');
      try {
        const r = tipoActual
          ? await api('PUT', `tipos_cuenta/${tipoActual.id}`, datos)
          : await api('POST', 'tipos_cuenta', datos);
        dlg.cerrar();
        avisar(tipoActual ? 'Tipo de cuenta actualizado.' : `Se agregó el tipo «${datos.nombre}».`);
        alGuardar?.(r.id);
      } catch (e) {
        errorEn(cuerpo, e);
      } finally {
        guardar.removeAttribute('aria-disabled');
      }
    },
  });
}

export function dialogoGestionarTipos({ alElegir } = {}) {
  const lista = h('div');
  const pintar = () => {
    const d = estado.datos;
    const tipos = d.tipos_cuenta ?? [];
    if (!tipos.length) {
      vaciar(lista, h('p', { class: 'vacio' }, 'No hay tipos de cuenta.'));
      return;
    }
    vaciar(lista, h('ul', { class: 'lista-ajustes' }, tipos.map((t) => {
      const usos = d.cuentas.filter((c) => c.tipo_id === t.id).length;
      const textoUsos = usos === 0 ? 'Sin cuentas' : usos === 1 ? '1 cuenta' : `${usos} cuentas`;
      return h('li', null,
        h('div', null,
          h('p', { class: 'nombre' }, t.nombre),
          h('p', { class: 'ayuda' }, `${COMPORTAMIENTOS[t.base] ?? t.base} · ${textoUsos}`)),
        h('div', { class: 'acciones' },
          h('button', {
            type: 'button', class: 'boton pequeno', dataset: { foco: `tipo-cuenta-${t.id}` },
            onclick: () => dialogoTipoCuenta(t),
          }, icono('editar', { tam: 16 }), 'Editar'),
          h('button', {
            type: 'button', class: 'boton pequeno sutil',
            onclick: async () => {
              const ok = await confirmar({
                titulo: `¿Borrar el tipo «${t.nombre}»?`,
                mensaje: 'Solo se puede borrar si ninguna cuenta lo está usando.',
                aceptar: 'Borrar', peligro: true,
              });
              if (!ok) return;
              try {
                await api('DELETE', `tipos_cuenta/${t.id}`);
                avisar('Tipo de cuenta borrado.');
              } catch (e) {
                avisar(e.message, { tipo: 'error' });
              }
            },
          }, 'Borrar')));
    })));
  };
  pintar();
  const desuscribir = alCambiar(pintar);
  const nuevo = h('button', {
    type: 'button', class: 'boton primario',
    onclick: () => dialogoTipoCuenta(null, { alGuardar: (nuevoId) => alElegir?.(nuevoId) }),
  }, icono('mas', { tam: 18 }), 'Nuevo tipo');
  let dlg;
  const cerrar = h('button', { type: 'button', class: 'boton', onclick: () => dlg.cerrar() }, 'Cerrar');
  dlg = abrirDialogo({
    titulo: 'Tipos de cuenta',
    formulario: false,
    cuerpo: [
      h('p', { class: 'ayuda' }, 'Cree, renombre o borre tipos de cuenta para organizarlos a su manera (por ejemplo: Ahorros, Bolsillo, CDT).'),
      lista,
    ],
    pie: [cerrar, nuevo],
    alCerrar: () => desuscribir(),
  });
}

// --------------------------------------------------------------- cuentas

export function dialogoCuenta(cuenta = null) {
  const id = uid('cuenta');
  const d = estado.datos;
  const tieneMovs = cuenta && d.movimientos.some((m) => m.cuenta_id === cuenta.id || m.destino_id === cuenta.id);
  const nombre = h('input', {
    type: 'text', id: `${id}-nombre`, name: 'nombre', maxlength: 60, required: true,
    autocomplete: 'off', value: cuenta?.nombre ?? '',
  });
  nombre.addEventListener('input', () => limpiarError(nombre.closest('.campo')));
  const tipo = h('select', { id: `${id}-tipo`, name: 'tipo_id' });
  const tipoSeleccionado = () => estado.idx.tipos_cuenta.get(Number(tipo.value)) ?? null;
  const baseSeleccionada = () => tipoSeleccionado()?.base ?? cuenta?.tipo ?? 'banco';
  const esCredito = () => baseSeleccionada() === 'credito';
  const inicio = h('input', { type: 'date', id: `${id}-inicio`, name: 'inicio', value: cuenta?.inicio ?? L.hoyISO(), min: '2000-01-01', max: '2100-12-31' });
  const valorInicial = cuenta?.saldo_inicial == null ? null : cuenta.tipo === 'credito' ? -cuenta.saldo_inicial : cuenta.saldo_inicial;
  const saldoCaja = campoMonto({ id: `${id}-saldo`, valor: valorInicial, negativo: true });
  const saldo = saldoCaja.querySelector('input');
  const etiquetaSaldo = h('label', { for: `${id}-saldo` });
  const ayudaSaldo = h('p', { class: 'ayuda', id: `${id}-saldo-ayuda` });
  saldo.setAttribute('aria-describedby', ayudaSaldo.id);
  const cupoCaja = campoMonto({ id: `${id}-cupo`, valor: cuenta?.cupo ?? null });
  const corte = h('input', { type: 'number', id: `${id}-corte`, name: 'dia_corte', min: 1, max: 31, step: 1, inputmode: 'numeric', value: cuenta?.dia_corte ?? 15 });
  const pago = h('input', { type: 'number', id: `${id}-pago`, name: 'dia_pago', min: 1, max: 31, step: 1, inputmode: 'numeric', value: cuenta?.dia_pago ?? 5 });
  let incluyeDia = Boolean(cuenta?.corte_incluye_dia);
  const previaCiclo = h('p', { class: 'vista-previa-ciclo', 'aria-live': 'polite' });
  const actualizarPrevia = () => {
    const dc = Number(corte.value);
    const dp = Number(pago.value);
    if (!Number.isInteger(dc) || dc < 1 || dc > 31 || !Number.isInteger(dp) || dp < 1 || dp > 31) {
      previaCiclo.textContent = 'Escriba un día de corte y de pago entre 1 y 31 para ver el ejemplo del ciclo.';
      return;
    }
    const hoy = L.hoyISO();
    const C = L.cortePara(hoy, dc, incluyeDia);
    const { desde, hasta } = L.rangoCiclo(C, dc, incluyeDia);
    const fPago = L.fechaPago(C, dp);
    const mesTexto = L.mesDe(fPago) === L.mesDe(C) ? 'mismo mes' : 'mes siguiente';
    previaCiclo.textContent = `Ejemplo con estas fechas: compras del ${L.fechaCorta(desde)} al ${L.fechaCorta(hasta)} · corte el ${L.fechaCorta(C)} · pago a más tardar el ${L.fechaCorta(fPago)} (${mesTexto}).`;
  };
  corte.addEventListener('input', actualizarPrevia);
  pago.addEventListener('input', actualizarPrevia);
  const reglaCorte = grupoChips({
    nombre: `${id}-regla-corte`,
    leyenda: 'Compras hechas el mismo día de corte',
    clase: 'segmentos auto',
    valor: incluyeDia ? 'actual' : 'nuevo',
    opciones: [
      { valor: 'nuevo', texto: 'Abren el nuevo ciclo' },
      { valor: 'actual', texto: 'Cierran el ciclo actual' },
    ],
    alCambiar: (v) => {
      incluyeDia = v === 'actual';
      actualizarPrevia();
    },
  });
  actualizarPrevia();
  const nota = h('textarea', { id: `${id}-nota`, name: 'nota', maxlength: 300, rows: 2 });
  nota.value = cuenta?.nota ?? '';
  const archivada = h('input', { type: 'checkbox', id: `${id}-archivada`, name: 'archivada', checked: !!cuenta?.archivada });
  const credito = h('div', { class: 'dialogo-campos' },
    h('div', { class: 'form-fila' },
      campo({ etiqueta: 'Cupo', id: `${id}-cupo`, control: cupoCaja, campo: 'cupo', opcional: true }),
      campo({ etiqueta: 'Día de corte', id: `${id}-corte`, control: corte, campo: 'dia_corte' }),
      campo({ etiqueta: 'Día límite de pago', id: `${id}-pago`, control: pago, campo: 'dia_pago' })),
    reglaCorte,
    previaCiclo);
  const ajustarTipo = () => {
    credito.hidden = !esCredito();
    etiquetaSaldo.textContent = esCredito() ? 'Deuda en la fecha de inicio' : 'Saldo en la fecha de inicio';
    ayudaSaldo.textContent = esCredito()
      ? 'Lo que debía en la tarjeta ese día. Déjelo vacío si aún no lo sabe: se puede poner en el Cierre del día.'
      : 'Lo que había en la cuenta al empezar ese día. Déjelo vacío si aún no lo sabe: se puede poner en el Cierre del día.';
  };
  const llenarTipos = (preferido = null) => {
    const tipos = estado.datos.tipos_cuenta ?? [];
    const disponible = (t) => !tieneMovs || t.base === cuenta.tipo;
    let elegido = preferido != null ? tipos.find((t) => t.id === Number(preferido) && disponible(t)) : null;
    if (!elegido && cuenta?.tipo_id != null) elegido = tipos.find((t) => t.id === cuenta.tipo_id && disponible(t));
    if (!elegido && cuenta?.tipo) elegido = tipos.find((t) => t.base === cuenta.tipo && disponible(t));
    if (!elegido) elegido = tipos.find(disponible) ?? tipos[0] ?? null;
    tipo.replaceChildren(...tipos.map((t) => h('option', {
      value: String(t.id),
      selected: elegido ? t.id === elegido.id : false,
      disabled: !disponible(t),
    }, t.nombre)));
    ajustarTipo();
  };
  llenarTipos(cuenta?.tipo_id ?? null);
  tipo.addEventListener('change', ajustarTipo);
  const desuscribir = alCambiar(() => llenarTipos(Number(tipo.value)));
  const botonesTipo = h('div', { class: 'acciones-campo' },
    h('button', {
      type: 'button', class: 'boton pequeno',
      onclick: () => dialogoTipoCuenta(null, { alGuardar: (nuevoId) => llenarTipos(nuevoId) }),
    }, icono('mas', { tam: 16 }), 'Nuevo tipo'),
    h('button', {
      type: 'button', class: 'boton pequeno sutil',
      onclick: () => dialogoGestionarTipos({ alElegir: (nuevoId) => llenarTipos(nuevoId) }),
    }, icono('ajustes', { tam: 16 }), 'Gestionar tipos'));
  const leer = () => JSON.stringify([nombre.value, tipo.value, inicio.value, saldo.value, cupoCaja.querySelector('input').value, corte.value, pago.value, incluyeDia, nota.value, archivada.checked]);
  const original = leer();
  const cuerpo = h('div', { class: 'dialogo-campos' },
    campo({ etiqueta: 'Nombre', id: `${id}-nombre`, control: nombre, campo: 'nombre' }),
    h('div', { class: 'form-fila' },
      h('div', { class: 'campo', dataset: { campo: 'tipo_id' } },
        h('label', { for: `${id}-tipo` }, 'Tipo'),
        tipo,
        botonesTipo,
        tieneMovs ? h('p', { class: 'ayuda', id: `${id}-tipo-ayuda` }, 'Solo puede cambiar a tipos con el mismo funcionamiento porque ya tiene movimientos.') : null),
      campo({ etiqueta: 'Lleva la cuenta desde', id: `${id}-inicio`, control: inicio, campo: 'inicio' })),
    h('div', { class: 'campo', dataset: { campo: 'saldo_inicial' } }, etiquetaSaldo, saldoCaja, ayudaSaldo),
    credito,
    campo({ etiqueta: 'Nota', id: `${id}-nota`, control: nota, opcional: true }),
    cuenta ? h('label', { class: 'check', for: `${id}-archivada` }, archivada, 'Archivar (deja de aparecer para elegir; su historial se conserva)') : null);
  if (tieneMovs) tipo.setAttribute('aria-describedby', `${id}-tipo-ayuda`);
  const guardar = h('button', { type: 'submit', class: 'boton primario' }, cuenta ? 'Guardar cambios' : 'Agregar cuenta');
  const borrar = cuenta ? h('button', {
    type: 'button', class: 'boton peligro',
    onclick: async () => {
      const ok = await confirmar({ titulo: `¿Borrar ${cuenta.nombre}?`, mensaje: 'Solo se puede borrar una cuenta sin movimientos. Si tiene, archívela.', aceptar: 'Borrar', peligro: true });
      if (!ok) return;
      try {
        await api('DELETE', `cuentas/${cuenta.id}`);
        dlg.cerrar();
        avisar('Cuenta borrada.');
      } catch (e) {
        avisar(e.message, { tipo: 'error' });
      }
    },
  }, icono('borrar', { tam: 18 }), 'Borrar') : null;
  const dlg = abrirDialogo({
    titulo: cuenta ? `Editar ${cuenta.nombre}` : 'Agregar cuenta', cuerpo, pie: [guardar], izquierda: borrar ? [borrar] : null,
    sucio: () => leer() !== original,
    alCerrar: () => desuscribir(),
    alEnviar: async () => {
      limpiarErrores(cuerpo);
      const tSel = tipoSeleccionado();
      const v = leerMonto(saldo);
      const datos = {
        nombre: nombre.value.trim(),
        tipo_id: tSel?.id ?? null,
        tipo: tSel?.base ?? cuenta?.tipo ?? 'banco',
        inicio: inicio.value,
        saldo_inicial: v == null ? null : esCredito() ? -v : v,
        cupo: esCredito() ? leerMonto(cupoCaja.querySelector('input')) : null,
        dia_corte: esCredito() ? Number(corte.value) || null : null,
        dia_pago: esCredito() ? Number(pago.value) || null : null,
        corte_incluye_dia: esCredito() ? incluyeDia : false,
        nota: nota.value.trim(), archivada: archivada.checked,
      };
      if (!datos.nombre) {
        mostrarError(nombre.closest('.campo'), 'Escriba el nombre.');
        nombre.focus();
        return;
      }
      guardar.setAttribute('aria-disabled', 'true');
      try {
        if (cuenta) await api('PUT', `cuentas/${cuenta.id}`, datos);
        else await api('POST', 'cuentas', datos);
        dlg.cerrar();
        avisar(cuenta ? 'Cambios guardados.' : `Se agregó la cuenta ${datos.nombre}.`);
      } catch (e) {
        errorEn(cuerpo, e);
      } finally {
        guardar.removeAttribute('aria-disabled');
      }
    },
  });
}

// ------------------------------------------------------------ categorías

function dialogoCategoria(cat, tipo) {
  const id = uid('cat');
  const nombre = h('input', { type: 'text', id: `${id}-nombre`, maxlength: 40, autocomplete: 'off', value: cat?.nombre ?? '' });
  const archivada = h('input', { type: 'checkbox', id: `${id}-archivada`, checked: !!cat?.archivada });
  const original = JSON.stringify([nombre.value, archivada.checked]);
  const cuerpo = h('div', { class: 'dialogo-campos' },
    campo({ etiqueta: 'Nombre', id: `${id}-nombre`, control: nombre, campo: 'nombre' }),
    cat && !cat.clave ? h('label', { class: 'check', for: `${id}-archivada` }, archivada, 'Archivar (no aparece para elegir)') : null,
    cat?.clave ? h('p', { class: 'ayuda' }, 'El programa usa esta categoría por dentro: puede cambiarle el nombre, pero no archivarla ni borrarla.') : null);
  const guardar = h('button', { type: 'submit', class: 'boton primario' }, cat ? 'Guardar cambios' : 'Agregar');
  const dlg = abrirDialogo({
    titulo: cat ? `Editar ${cat.nombre}` : `Nueva categoría de ${tipo === 'gasto' ? 'gasto' : 'ingreso'}`,
    angosto: true, cuerpo, pie: [guardar],
    sucio: () => JSON.stringify([nombre.value, archivada.checked]) !== original,
    alEnviar: async () => {
      limpiarErrores(cuerpo);
      if (!nombre.value.trim()) {
        mostrarError(nombre.closest('.campo'), 'Escriba el nombre.');
        nombre.focus();
        return;
      }
      guardar.setAttribute('aria-disabled', 'true');
      try {
        const datos = { nombre: nombre.value.trim(), archivada: archivada.checked };
        if (cat) await api('PUT', `categorias/${cat.id}`, datos);
        else await api('POST', 'categorias', { ...datos, tipo });
        dlg.cerrar();
        avisar(cat ? 'Cambios guardados.' : `Se agregó la categoría ${datos.nombre}.`);
      } catch (e) {
        errorEn(cuerpo, e);
      } finally {
        guardar.removeAttribute('aria-disabled');
      }
    },
  });
}

// --------------------------------------------------------- gastos fijos

function dialogoFijo(fijo = null) {
  const id = uid('fijo');
  const d = estado.datos;
  const nombre = h('input', { type: 'text', id: `${id}-nombre`, maxlength: 60, autocomplete: 'off', value: fijo?.nombre ?? '' });
  const tipo = opcionesSelect(h('select', { id: `${id}-tipo` }), [{ valor: 'gasto', texto: 'Gasto' }, { valor: 'ingreso', texto: 'Ingreso' }], fijo?.tipo ?? 'gasto');
  const montoCaja = campoMonto({ id: `${id}-monto`, valor: fijo?.monto ?? null });
  const cuenta = opcionesSelect(h('select', { id: `${id}-cuenta` }), [{ valor: '', texto: 'La que esté elegida' },
    ...d.cuentas.filter((c) => !c.archivada && c.tipo !== 'inversion').map((c) => ({ valor: c.id, texto: c.nombre }))], fijo?.cuenta_id ?? '');
  const categoria = h('select', { id: `${id}-categoria` });
  const sub = h('select', { id: `${id}-sub` });
  const detalle = h('input', { type: 'text', id: `${id}-detalle`, maxlength: 200, autocomplete: 'off', value: fijo?.detalle ?? '' });
  const dia = h('input', { type: 'number', id: `${id}-dia`, min: 1, max: 31, step: 1, inputmode: 'numeric', value: fijo?.dia_mes ?? '' });
  const llenarCategorias = (valor) => opcionesSelect(categoria, [{ valor: '', texto: 'Elegir al registrar' },
    ...d.categorias.filter((c) => c.tipo === tipo.value && !c.archivada).map((c) => ({ valor: c.id, texto: c.nombre }))], valor);
  const llenarSubs = (valor) => opcionesSelect(sub, [{ valor: '', texto: 'Ninguna' },
    ...d.subcategorias.filter((s) => String(s.categoria_id) === categoria.value).map((s) => ({ valor: s.id, texto: s.nombre }))], valor);
  llenarCategorias(fijo?.categoria_id ?? '');
  llenarSubs(fijo?.subcategoria_id ?? '');
  tipo.addEventListener('change', () => { llenarCategorias(''); llenarSubs(''); });
  categoria.addEventListener('change', () => llenarSubs(''));
  const leer = () => JSON.stringify([nombre.value, tipo.value, montoCaja.querySelector('input').value, cuenta.value, categoria.value, sub.value, detalle.value, dia.value]);
  const original = leer();
  const cuerpo = h('div', { class: 'dialogo-campos' },
    h('div', { class: 'form-fila' },
      campo({ etiqueta: 'Nombre del botón', id: `${id}-nombre`, control: nombre, campo: 'nombre' }),
      campo({ etiqueta: 'Tipo', id: `${id}-tipo`, control: tipo, campo: 'tipo' })),
    h('div', { class: 'form-fila' },
      campo({ etiqueta: 'Monto', id: `${id}-monto`, control: montoCaja, campo: 'monto', opcional: true, ayuda: 'Vacío si cambia cada mes.' }),
      campo({ etiqueta: 'Día del mes en que se paga', id: `${id}-dia`, control: dia, campo: 'dia_mes', opcional: true, ayuda: 'Para recordárselo en Inicio.' })),
    h('div', { class: 'form-fila' },
      campo({ etiqueta: 'Categoría', id: `${id}-categoria`, control: categoria, campo: 'categoria_id' }),
      campo({ etiqueta: 'Subcategoría', id: `${id}-sub`, control: sub, campo: 'subcategoria_id' })),
    h('div', { class: 'form-fila' },
      campo({ etiqueta: 'Cuenta', id: `${id}-cuenta`, control: cuenta, campo: 'cuenta_id' }),
      campo({ etiqueta: 'Detalle', id: `${id}-detalle`, control: detalle, campo: 'detalle', opcional: true, ayuda: 'Si lo deja vacío se usa el nombre.' })));
  const guardar = h('button', { type: 'submit', class: 'boton primario' }, fijo ? 'Guardar cambios' : 'Agregar');
  const dlg = abrirDialogo({
    titulo: fijo ? `Editar ${fijo.nombre}` : 'Nuevo gasto fijo', cuerpo, pie: [guardar],
    sucio: () => leer() !== original,
    alEnviar: async () => {
      limpiarErrores(cuerpo);
      if (!nombre.value.trim()) {
        mostrarError(nombre.closest('.campo'), 'Escriba el nombre.');
        nombre.focus();
        return;
      }
      const datos = {
        nombre: nombre.value.trim(), tipo: tipo.value, monto: leerMonto(montoCaja.querySelector('input')),
        cuenta_id: cuenta.value ? Number(cuenta.value) : null, categoria_id: categoria.value ? Number(categoria.value) : null,
        subcategoria_id: sub.value ? Number(sub.value) : null, detalle: detalle.value.trim(), dia_mes: dia.value ? Number(dia.value) : null,
      };
      guardar.setAttribute('aria-disabled', 'true');
      try {
        if (fijo) await api('PUT', `fijos/${fijo.id}`, datos);
        else await api('POST', 'fijos', datos);
        dlg.cerrar();
        avisar(fijo ? 'Cambios guardados.' : `Se agregó el gasto fijo ${datos.nombre}.`);
      } catch (e) {
        errorEn(cuerpo, e);
      } finally {
        guardar.removeAttribute('aria-disabled');
      }
    },
  });
}

// ------------------------------------------------------------------ vista

function seccion(id, titulo, ...hijos) {
  return h('section', { class: 'tarjeta seccion', id: `ajustes-${id}`, 'aria-labelledby': `ajustes-${id}-titulo` },
    h('h2', { id: `ajustes-${id}-titulo`, tabindex: -1 }, titulo), hijos);
}

function metas() {
  const d = estado.datos;
  const tope = campoMonto({ id: 'meta-tope', valor: d.config.tope_gasto });
  const ahorro = campoMonto({ id: 'meta-ahorro', valor: d.config.meta_ahorro });
  const guardar = h('button', { type: 'submit', class: 'boton primario' }, 'Guardar metas');
  const form = h('form', { class: 'form-linea', novalidate: true },
    campo({ etiqueta: 'Tope de gasto mensual', id: 'meta-tope', control: tope, campo: 'tope_gasto', ayuda: 'Inicio le avisa cuando se acerque.' }),
    campo({ etiqueta: 'Meta de ahorro mensual', id: 'meta-ahorro', control: ahorro, campo: 'meta_ahorro', ayuda: 'Ingresos menos gastos del mes.' }),
    guardar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    guardar.setAttribute('aria-disabled', 'true');
    try {
      await api('PUT', 'config', { tope_gasto: leerMonto(tope.querySelector('input')), meta_ahorro: leerMonto(ahorro.querySelector('input')) });
      avisar('Metas guardadas.');
    } catch (err) {
      errorEn(form, err);
    } finally {
      guardar.removeAttribute('aria-disabled');
    }
  });
  return form;
}

function listaCuentas() {
  const d = estado.datos;
  return h('ul', { class: 'lista-ajustes' }, d.cuentas.map((c) => h('li', null,
    h('div', null,
      h('p', { class: 'nombre' }, c.nombre, c.archivada ? h('span', { class: 'insignia' }, ' Archivada') : null),
      h('p', { class: 'ayuda' }, [
        nombreTipoCuenta(c),
        `desde el ${L.fechaCorta(c.inicio, { anio: true })}`,
        c.saldo_inicial == null ? 'sin saldo de partida' : c.tipo === 'credito' ? `deuda de partida ${L.pesos(-c.saldo_inicial)}` : `saldo de partida ${L.pesos(c.saldo_inicial)}`,
        c.tipo === 'credito' ? `corte día ${c.dia_corte} (${c.corte_incluye_dia ? 'cierra ciclo' : 'abre ciclo'}), pago día ${c.dia_pago}${c.cupo ? `, cupo ${L.pesos(c.cupo)}` : ''}` : null,
      ].filter(Boolean).join(' · '))),
    h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'boton pequeno', dataset: { foco: `cuenta-${c.id}` }, onclick: () => dialogoCuenta(c) },
      icono('editar', { tam: 16 }), 'Editar')))));
}

function listaCategorias(tipo) {
  const d = estado.datos;
  return h('ul', { class: 'lista-ajustes' }, d.categorias.filter((c) => c.tipo === tipo).map((c) => {
    const subs = d.subcategorias.filter((s) => s.categoria_id === c.id);
    const idNueva = `nueva-sub-${c.id}`;
    const nueva = h('input', { type: 'text', id: idNueva, maxlength: 40, autocomplete: 'off', placeholder: 'Nueva subcategoría' });
    const agregar = async () => {
      const nombre = nueva.value.trim();
      if (!nombre) {
        nueva.focus();
        return;
      }
      try {
        await api('POST', 'subcategorias', { categoria_id: c.id, nombre });
        avisar(`Se agregó ${nombre} a ${c.nombre}.`);
      } catch (e) {
        avisar(e.message, { tipo: 'error' });
      }
    };
    nueva.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        agregar();
      }
    });
    const borrar = async () => {
      const ok = await confirmar({ titulo: `¿Borrar la categoría ${c.nombre}?`, mensaje: 'Solo se puede borrar si no tiene movimientos. Si tiene, archívela.', aceptar: 'Borrar', peligro: true });
      if (!ok) return;
      try {
        await api('DELETE', `categorias/${c.id}`);
        avisar('Categoría borrada.');
      } catch (e) {
        avisar(e.message, { tipo: 'error' });
      }
    };
    return h('li', null,
      h('p', { class: 'nombre' }, c.nombre, c.archivada ? h('span', { class: 'insignia' }, 'Archivada') : null),
      h('div', { class: 'acciones' },
        h('button', { type: 'button', class: 'boton pequeno', dataset: { foco: `categoria-${c.id}` }, onclick: () => dialogoCategoria(c, tipo) }, icono('editar', { tam: 16 }), 'Editar'),
        c.clave ? null : h('button', { type: 'button', class: 'boton pequeno sutil', onclick: borrar }, 'Borrar')),
      tipo === 'gasto' ? h('div', { class: 'subs' },
        subs.map((s) => h('span', { class: 'sub-ficha' }, s.nombre, h('button', {
          type: 'button', class: 'icono-boton', 'aria-label': `Quitar la subcategoría ${s.nombre}`,
          onclick: async () => {
            const ok = await confirmar({ titulo: `¿Quitar ${s.nombre}?`, mensaje: 'Los movimientos que la tenían quedan solo con la categoría.', aceptar: 'Quitar', peligro: true });
            if (!ok) return;
            try {
              await api('DELETE', `subcategorias/${s.id}`);
              avisar('Subcategoría quitada.');
            } catch (e) {
              avisar(e.message, { tipo: 'error' });
            }
          },
        }, icono('cerrar', { tam: 14 })))),
        h('label', { for: idNueva, class: 'solo-lectores' }, `Nueva subcategoría de ${c.nombre}`),
        nueva,
        h('button', { type: 'button', class: 'boton pequeno', onclick: agregar }, icono('mas', { tam: 16 }), 'Agregar')) : null);
  }));
}

function listaFijos() {
  const d = estado.datos;
  if (!d.fijos.length) return h('p', { class: 'vacio' }, 'No hay gastos fijos.');
  return h('ul', { class: 'lista-ajustes' }, d.fijos.map((f) => h('li', null,
    h('div', null,
      h('p', { class: 'nombre' }, f.nombre),
      h('p', { class: 'ayuda' }, [
        f.monto ? L.pesos(f.monto) : 'monto variable',
        f.categoria_id ? [nombreCategoria(f.categoria_id), nombreSub(f.subcategoria_id)].filter(Boolean).join(' › ') : null,
        f.cuenta_id ? nombreCuenta(f.cuenta_id) : null,
        f.dia_mes ? `se paga el día ${f.dia_mes}` : null,
      ].filter(Boolean).join(' · '))),
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'boton pequeno', dataset: { foco: `fijo-${f.id}` }, onclick: () => dialogoFijo(f) }, icono('editar', { tam: 16 }), 'Editar'),
      h('button', {
        type: 'button', class: 'boton pequeno sutil',
        onclick: async () => {
          const ok = await confirmar({ titulo: `¿Borrar el gasto fijo ${f.nombre}?`, mensaje: 'Los movimientos ya registrados no cambian.', aceptar: 'Borrar', peligro: true });
          if (!ok) return;
          try {
            await api('DELETE', `fijos/${f.id}`);
            avisar('Gasto fijo borrado.');
          } catch (e) {
            avisar(e.message, { tipo: 'error' });
          }
        },
      }, 'Borrar')))));
}

function respaldo() {
  const archivo = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  archivo.addEventListener('change', async () => {
    const file = archivo.files?.[0];
    archivo.value = '';
    if (!file) return;
    let carga;
    try {
      carga = JSON.parse(await file.text());
    } catch {
      avisar('El archivo seleccionado no es un JSON válido.', { tipo: 'error' });
      return;
    }
    if (carga?.formato !== 'registroDEgastos' || carga?.version !== 1 || !carga?.datos || typeof carga.datos !== 'object') {
      avisar('El archivo no es una copia de seguridad de Registro de gastos.', { tipo: 'error' });
      return;
    }
    const d = carga.datos;
    const nMovs = Array.isArray(d.movimientos) ? d.movimientos.length : 0;
    const nCuentas = Array.isArray(d.cuentas) ? d.cuentas.length : 0;
    const nPersonas = Array.isArray(d.personas) ? d.personas.length : 0;
    const fechaCopia = typeof carga.exportado === 'string' && carga.exportado.length >= 10
      ? carga.exportado.slice(0, 10) : 'fecha desconocida';
    const ok = await confirmar({
      titulo: '¿Restaurar copia de seguridad?',
      mensaje: [
        `Archivo del ${fechaCopia}: ${nCuentas} cuentas, ${nMovs} movimientos y ${nPersonas} personas.`,
        'Reemplazará los datos actuales de este dispositivo.',
      ],
      aceptar: 'Restaurar copia',
      peligro: true,
    });
    if (!ok) return;
    try {
      const r = await api('POST', 'importar', carga);
      dispatchEvent(new CustomEvent('apariencia-actualizada', { detail: r.datos?.config?.apariencia ?? null }));
      avisar(r.respaldo_previo
        ? `Copia restaurada. Se guardó un respaldo previo en ${r.respaldo_previo}.`
        : 'Copia de seguridad restaurada.');
    } catch (e) {
      avisar(e.message, { tipo: 'error' });
    }
  });

  const descargarJson = () => {
    const json = JSON.stringify(construirRespaldo(estado.datos), null, 2);
    const nombre = `respaldo_gastos_${marcaTiempoArchivo()}.json`;
    descargarArchivo(new Blob([json], { type: 'application/json; charset=utf-8' }), nombre);
    avisar(`Se descargó ${nombre}. Guárdelo en un lugar seguro o envíeselo si cambia de dispositivo.`);
  };

  const botonesServidor = esModoServidor() ? [
    h('button', {
      type: 'button', class: 'boton',
      onclick: async () => {
        try {
          const r = await enviar('POST', 'respaldo');
          avisar(`Copia guardada: ${r.archivo}.`, { accion: { texto: 'Abrir carpeta', icono: 'carpeta', alHacer: () => enviar('POST', 'abrir', { que: 'respaldos' }) } });
        } catch (e) {
          avisar(e.message, { tipo: 'error' });
        }
      },
    }, icono('respaldo', { tam: 18 }), 'Hacer una copia ahora'),
    h('button', { type: 'button', class: 'boton', onclick: () => enviar('POST', 'abrir', { que: 'respaldos' }).catch((e) => avisar(e.message, { tipo: 'error' })) },
      icono('carpeta', { tam: 18 }), 'Abrir carpeta de copias'),
    h('button', { type: 'button', class: 'boton', onclick: () => exportarExcel() }, icono('tabla', { tam: 18 }), 'Exportar todo a Excel'),
    h('button', { type: 'button', class: 'boton', onclick: () => enviar('POST', 'abrir', { que: 'exportes' }).catch((e) => avisar(e.message, { tipo: 'error' })) },
      icono('carpeta', { tam: 18 }), 'Abrir carpeta de Excel'),
  ] : [
    h('button', { type: 'button', class: 'boton', onclick: () => exportarExcel() }, icono('tabla', { tam: 18 }), 'Exportar todo a Excel'),
  ];

  return h('div', { class: 'form-linea' },
    ...botonesServidor,
    h('button', { type: 'button', class: 'boton', onclick: descargarJson }, icono('descargar', { tam: 18 }), 'Descargar copia (.json)'),
    h('button', { type: 'button', class: 'boton', onclick: () => archivo.click() }, icono('respaldo', { tam: 18 }), 'Restaurar copia (.json)'),
    archivo);
}

function atajos() {
  const check = h('input', { type: 'checkbox', id: 'atajos-activos', checked: atajosActivos() });
  check.addEventListener('change', () => {
    ponerAtajos(check.checked);
    avisar(check.checked ? 'Atajos activados.' : 'Atajos desactivados.');
  });
  const lista = [['I', 'Inicio'], ['R', 'Registrar'], ['M', 'Movimientos'], ['P', 'Personas'], ['T', 'Tarjeta'], ['C', 'Cierre del día'], ['A', 'Ajustes']];
  return [
    h('label', { class: 'check', for: 'atajos-activos' }, check, 'Usar atajos de teclado'),
    h('p', { class: 'ayuda' }, 'Una letra lleva a cada sección cuando no está escribiendo en un campo. En los formularios, Ctrl+Enter guarda.'),
    h('dl', { class: 'atajos-lista' }, lista.map(([k, t]) => [h('dt', null, h('kbd', null, k)), h('dd', { class: 'suave' }, t)])),
  ];
}

function apagar() {
  return h('div', { class: 'form-linea' },
    h('p', null, 'Cerrar la ventana deja el programa listo en segundo plano. Este botón lo apaga del todo; para volver a usarlo, abra el programa de nuevo.'),
    h('button', {
      type: 'button', class: 'boton peligro',
      onclick: async () => {
        const ok = await confirmar({ titulo: '¿Cerrar el programa?', mensaje: 'Sus datos ya están guardados. Para volver a usarlo, abra el programa de nuevo.', aceptar: 'Cerrar el programa' });
        if (!ok) return;
        try {
          await enviar('POST', 'apagar');
        } catch {
          /* ya estaba cerrado */
        }
        vaciar(document.getElementById('contenido'), h('div', { class: 'apagado' },
          h('h1', null, 'El programa se cerró'),
          h('p', null, 'Ya puede cerrar esta ventana. Sus datos quedaron guardados.')));
      },
    }, icono('apagar', { tam: 18 }), 'Cerrar el programa'));
}

export default {
  render(main, ruta) {
    const servidor = esModoServidor();
    const indice = [['metas', 'Metas'], ['cuentas', 'Cuentas'], ['categorias', 'Categorías'], ['fijos', 'Gastos fijos'],
      ['apariencia', 'Apariencia'], ['atajos', 'Atajos'], ['respaldo', 'Copias y Excel']];
    if (servidor) indice.push(['cerrar', 'Cerrar']);
    vaciar(main,
      h('div', { class: 'cabecera' }, h('h1', null, 'Ajustes')),
      h('nav', { class: 'ajustes-indice', 'aria-label': 'Secciones de ajustes' },
        indice.map(([id, texto]) => h('a', { class: 'boton pequeno', href: `#/ajustes?ir=${id}` }, texto))),
      seccion('metas', 'Metas del mes', metas()),
      seccion('cuentas', 'Cuentas',
        h('p', { class: 'ayuda' }, 'Cada cuenta se lleva desde su fecha de inicio. El saldo de partida se puede poner aquí o en el Cierre del día.'),
        listaCuentas(),
        h('div', { class: 'acciones-campo seccion' },
          h('button', { type: 'button', class: 'boton', onclick: () => dialogoCuenta() }, icono('mas', { tam: 18 }), 'Agregar cuenta'),
          h('button', { type: 'button', class: 'boton sutil', onclick: () => dialogoGestionarTipos() }, icono('ajustes', { tam: 18 }), 'Gestionar tipos'))),
      seccion('categorias', 'Categorías',
        h('h3', null, 'De gasto'), listaCategorias('gasto'),
        h('p', null, h('button', { type: 'button', class: 'boton', onclick: () => dialogoCategoria(null, 'gasto') }, icono('mas', { tam: 18 }), 'Nueva categoría de gasto')),
        h('h3', { class: 'seccion' }, 'De ingreso'), listaCategorias('ingreso'),
        h('p', null, h('button', { type: 'button', class: 'boton', onclick: () => dialogoCategoria(null, 'ingreso') }, icono('mas', { tam: 18 }), 'Nueva categoría de ingreso'))),
      seccion('fijos', 'Gastos fijos',
        h('p', { class: 'ayuda' }, 'Botones en Registrar que llenan el formulario de una vez, como arriendo, internet o suscripciones.'),
        listaFijos(),
        h('p', { class: 'seccion' }, h('button', { type: 'button', class: 'boton', onclick: () => dialogoFijo() }, icono('mas', { tam: 18 }), 'Agregar gasto fijo'))),
      seccion('apariencia', 'Apariencia',
        h('p', null, 'Elija tema Claro, Oscuro o Sistema, y ajuste «Claridad» e «Intensidad». El programa recuerda lo que elija.'),
        h('p', null, h('button', { type: 'button', class: 'boton', popovertarget: 'apariencia' }, icono('sol', { tam: 18 }), 'Ajustar la apariencia'))),
      seccion('atajos', 'Atajos de teclado', atajos()),
      seccion('respaldo', 'Copias de seguridad y Excel',
        h('p', { class: 'ayuda' }, servidor
          ? 'El programa hace una copia sola cada día antes del primer cambio (últimos 30 días). También puede descargar una copia portable (.json) para pasarla a su teléfono.'
          : 'Sus datos se guardan solo en este teléfono o navegador. Descargue una copia (.json) de vez en cuando para no perder su historial si cambia de dispositivo.'),
        respaldo()),
      servidor ? seccion('cerrar', 'Cerrar el programa', apagar()) : null);

    const ir = ruta.params.get('ir');
    return {
      enfocar: ir ? () => {
        const t = document.getElementById(`ajustes-${ir}-titulo`);
        if (t) {
          t.scrollIntoView({ block: 'start' });
          t.focus({ preventScroll: true });
        }
      } : undefined,
    };
  },
};
