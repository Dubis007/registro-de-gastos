// Arma las hojas de Excel con todos los datos y guarda o descarga el archivo .xlsx.
import { avisar } from './ui.js';
import {
  estado, enviar, esModoServidor, descargarArchivo, marcaTiempoArchivo,
  nombreCuenta, nombreCategoria, nombreSub, nombrePersona,
} from './estado.js';
import { crearXlsx } from './xlsx.js';
import * as L from './logica.js';

const TIPO_CUENTA = { banco: 'Banco', efectivo: 'Efectivo', credito: 'Tarjeta de crédito', inversion: 'Inversión' };
const col = (titulo, tipo = 'texto', ancho = 14) => ({ titulo, tipo, ancho });

export function armarHojas(d, hoy = L.hoyISO()) {
  const movimientos = {
    nombre: 'Movimientos',
    columnas: [
      col('Fecha', 'fecha', 12), col('Tipo', 'texto', 30), col('Detalle', 'texto', 36), col('Categoría', 'texto', 18),
      col('Subcategoría', 'texto', 22), col('Cuenta', 'texto', 22), col('Hacia', 'texto', 22), col('Persona', 'texto', 16),
      col('Monto', 'moneda', 14), col('Gasto propio', 'moneda', 14), col('Ingreso', 'moneda', 14),
      col('Partes de otros', 'texto', 30), col('Cuotas', 'numero', 8), col('Por revisar', 'texto', 11), col('Comentario', 'texto', 60),
    ],
    filas: d.movimientos.map((m) => {
      const e = L.efectos(m);
      return [
        m.fecha, L.TIPOS[m.tipo]?.nombre ?? m.tipo, m.detalle, nombreCategoria(m.categoria_id), nombreSub(m.subcategoria_id),
        nombreCuenta(m.cuenta_id), nombreCuenta(m.destino_id), nombrePersona(m.persona_id), m.monto,
        e.gasto || null, e.ingreso || null,
        (m.partes ?? []).map((p) => `${nombrePersona(p.persona_id)} ${L.pesos(p.monto)}`).join(', '),
        m.cuotas > 1 ? m.cuotas : null, m.revisar ? 'Sí' : '', m.comentario,
      ];
    }),
  };

  const saldos = L.saldosCuentas(d, hoy);
  const cuentas = {
    nombre: 'Saldos',
    columnas: [col('Cuenta', 'texto', 24), col('Tipo', 'texto', 18), col('Desde', 'fecha', 12), col('Saldo de partida', 'moneda', 16),
      col('Saldo hoy', 'moneda', 16), col('Deuda hoy', 'moneda', 14), col('Archivada', 'texto', 10), col('Nota', 'texto', 50)],
    filas: d.cuentas.map((c) => {
      const s = saldos.get(c.id) ?? 0;
      return [c.nombre, TIPO_CUENTA[c.tipo], c.inicio, c.saldo_inicial, c.tipo === 'credito' ? null : s,
        c.tipo === 'credito' ? L.deudaDe(s) : null, c.archivada ? 'Sí' : '', c.nota];
    }),
  };

  const personasSaldo = L.saldosPersonas(d);
  const personas = {
    nombre: 'Personas',
    columnas: [col('Persona', 'texto', 22), col('Le debe a usted', 'moneda', 16), col('Usted le debe', 'moneda', 16),
      col('Movimientos', 'numero', 12), col('Último movimiento', 'fecha', 16), col('Nota', 'texto', 40)],
    filas: d.personas.map((p) => {
      const historial = L.historialPersona(d, p.id);
      const s = personasSaldo.get(p.id) ?? 0;
      return [p.nombre, s > 0 ? s : null, s < 0 ? -s : null, historial.length, historial.at(-1)?.m.fecha ?? null, p.nota];
    }),
  };

  const meses = L.mesesConMovimientos(d, hoy).slice().reverse();
  const resumenes = meses.map((mes) => L.resumenMes(d, mes));
  const mensual = {
    nombre: 'Resumen mensual',
    columnas: [col('Mes', 'texto', 20), col('Gastos', 'moneda', 14), col('Ingresos', 'moneda', 14), col('Ahorro', 'moneda', 14), col('Movimientos', 'numero', 12)],
    filas: resumenes.map((r) => [L.nombreMes(r.mes), r.gastos, r.ingresos, r.ahorro, r.n]),
  };
  const porCategoria = {
    nombre: 'Por categoría',
    columnas: [col('Mes', 'texto', 20), col('Tipo', 'texto', 10), col('Categoría', 'texto', 20), col('Subcategoría', 'texto', 22), col('Total', 'moneda', 14)],
    filas: resumenes.flatMap((r) => [
      ...r.porCategoria.flatMap((c) => c.subs.map((s) => [L.nombreMes(r.mes), 'Gasto', nombreCategoria(c.categoria_id), nombreSub(s.subcategoria_id), s.total])),
      ...r.ingresosPorCategoria.map((c) => [L.nombreMes(r.mes), 'Ingreso', nombreCategoria(c.categoria_id), '', c.total]),
    ]),
  };

  const historial = L.historialCierres(d, 100000);
  const cierres = {
    nombre: 'Cierres',
    columnas: [col('Fecha', 'fecha', 12), col('Cuenta', 'texto', 24), col('Saldo real', 'moneda', 14), col('Según el registro', 'moneda', 16),
      col('Diferencia', 'moneda', 12), col('Nota', 'texto', 40)],
    filas: historial.slice().reverse().flatMap(({ fecha, cuentas: cs }) => [...cs].map(([id, x]) => {
      const nota = d.cierres.find((c) => c.fecha === fecha && c.cuenta_id === id)?.nota ?? '';
      return [fecha, nombreCuenta(id), x.real, x.registro, x.diferencia, nota];
    })),
  };

  return [movimientos, cuentas, personas, mensual, porCategoria, cierres];
}

export async function exportarExcel() {
  try {
    const hojas = armarHojas(estado.datos);
    if (esModoServidor()) {
      const r = await enviar('POST', 'exportar', { hojas });
      avisar(`Se guardó el archivo ${r.archivo} en la carpeta exportes.`, {
        accion: {
          texto: 'Abrir', icono: 'tabla',
          alHacer: () => enviar('POST', 'abrir', { que: 'exporte', archivo: r.archivo }),
        },
      });
      return;
    }
    const bytes = crearXlsx(hojas);
    const nombre = `registro_${marcaTiempoArchivo()}.xlsx`;
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    descargarArchivo(blob, nombre);
    avisar(`Se descargó el archivo ${nombre}.`);
  } catch (e) {
    avisar(e.message, { tipo: 'error' });
  }
}
