// servicios/mantenimiento.js
// El aviso del mantenimiento del sistema (Lambda). Funciones puras.
//
// Etapas, con el vencimiento el 15:
//   * al_dia: falta mas que "dias_aviso" (o no hay vencimiento cargado);
//   * aviso: los ultimos dias, hasta el mismo 15 inclusive;
//   * suspendido: desde el 16, hasta que Lambda registra el pago. El catalogo
//     publico tampoco funciona (ver la migracion del catalogo suspendido).
// Si esta suspendido lo decide la base (ver la migracion de mantenimiento):
// aca solo se arma lo que se muestra.

const DIA = 24 * 60 * 60 * 1000

// "2026-12-15" -> "15/12"
export const diaMes = (fecha) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`

const sumarDias = (fecha, dias) => new Date(Date.parse(fecha) + dias * DIA).toISOString().slice(0, 10)

// "fila": lo que devuelve estado_servicio(), o null. "hoy" viene de la base,
// asi no importa la fecha que tenga la PC.
export function estadoDelServicio(fila) {
  if (!fila?.vence) return { etapa: 'al_dia' }
  const faltan = Math.round((Date.parse(fila.vence) - Date.parse(fila.hoy)) / DIA)

  let etapa = 'al_dia'
  if (fila.suspendido) etapa = 'suspendido'
  else if (faltan <= fila.dias_aviso) etapa = 'aviso'

  return {
    etapa,
    faltan,
    vence: diaMes(fila.vence),
    // El primer dia sin poder usar el panel.
    suspende: diaMes(sumarDias(fila.vence, 1)),
    monto: fila.monto === null ? null : Number(fila.monto),
  }
}

// El vencimiento que queda al registrar un mes pagado. Es solo para mostrarlo
// antes de confirmar (lo calcula la base): mismo dia del mes siguiente, o el
// ultimo dia si ese mes es mas corto.
export function vencimientoSiguiente(vence) {
  const [anio, mes, dia] = vence.split('-').map(Number)
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate()
  return new Date(Date.UTC(anio, mes, Math.min(dia, ultimo))).toISOString().slice(0, 10)
}

// Los renglones para transferir: [nombre, valor, si lleva boton de copiar].
export function datosDeTransferencia(fila) {
  return [
    ['CBU', fila.cbu, true],
    ['Alias', fila.alias, true],
    ['Cuenta', fila.cuenta, false],
    ['Titular', fila.titular, false],
    ['CUIL', fila.cuil, false],
    ['Banco', fila.banco, false],
  ].filter(([, valor]) => valor)
}

// El chat con Lambda para mandar el comprobante, o '' si no hay numero cargado.
export function enlaceComprobante(fila, comercio) {
  if (!fila.whatsapp) return ''
  const texto = `Hola, te mando el comprobante del pago del mantenimiento del sistema de ${comercio}.`
  return `https://wa.me/${fila.whatsapp}?text=${encodeURIComponent(texto)}`
}
