// servicios/catalogo.js
// Convierte lo que devuelve catalogo_publico() (un renglon por lote, ya
// contado por la base) en el catalogo que dibuja la pantalla: con el precio
// promedio, la marca, la familia y en el orden del stock.
// Funcion pura: no toca la red, se prueba con un script.

import { normalizar } from './texto.js'
import { aDiezmilesimos, promedio } from './lotes.js'
import { familiaDeCelular, marcaDe, ordenarLotes } from './orden.js'
import { resolverTramo } from './precios.js'
import { tarjetasDe } from './cuotas.js'
import { opcionesDeLista } from './lista.js'

export function armarCatalogo(crudo) {
  const cotizacion = Number(crudo.cotizacion)

  const celulares = ordenarLotes(
    crudo.celulares.map((lote) => ({
      clave: lote.clave,
      marca: marcaDe(lote.modelo),
      familia: familiaDeCelular(lote.modelo),
      modelo: lote.modelo,
      capacidad: lote.capacidad,
      color: lote.color,
      bateria: lote.bateria,
      detalles: lote.detalles,
      precio_usd: promedio(aDiezmilesimos(lote.suma_precio), lote.cantidad),
      cantidad: lote.cantidad,
      // La foto en Cloudinary (null si no tiene).
      imagen: lote.imagen || null,
    })),
  )

  // Escalas agrupadas por clave de accesorio, ya traducidas a pesos y dolares.
  const tramosPorClave = new Map()
  for (const escala of crudo.escalas) {
    if (!tramosPorClave.has(escala.clave)) tramosPorClave.set(escala.clave, [])
    tramosPorClave.get(escala.clave).push(resolverTramo(escala, cotizacion))
  }

  // Accesorios: la familia es el tipo y no hay marcas (todos comparten una vacia).
  const accesorios = ordenarLotes(
    crudo.accesorios.map((lote) => ({
      clave: lote.clave,
      marca: '',
      familia: normalizar(lote.tipo),
      tipo: lote.tipo,
      modelo: lote.modelo,
      color: lote.color,
      detalles: lote.detalles,
      precio_usd: promedio(aDiezmilesimos(lote.suma_precio), lote.cantidad),
      cantidad: lote.cantidad,
      imagen: lote.imagen || null,
      escalas:(tramosPorClave.get(lote.clave) || []).sort((a, b) => a.desde - b.desde),
    })),
  )

  // Los combos se muestran con los accesorios, en su propia familia "COMBOS".
  // Llegan de la base solo si hay stock para armarlos.
  const combos = (crudo.combos || []).map((combo) => ({
    clave: combo.clave,
    marca: '',
    familia: 'COMBOS',
    // Sin tipo: el nombre del combo ya lo dice ("COMBO CARGADOR...").
    tipo: '',
    modelo: combo.nombre,
    color: '',
    detalles: combo.detalle,
    precio_usd: Number(combo.precio),
    cantidad: combo.cantidad,
    imagen: null,
    escalas: [],
  }))

  // Las tarjetas con sus cuotas que eligio el dueno (vacio = no se muestran).
  // "planes" son los de la primera tarjeta (los de antes de las tarjetas).
  const cuotas = {
    tarjetas: tarjetasDe(crudo.cuotas),
    planes: crudo.cuotas?.planes || [],
    leyenda: crudo.cuotas?.leyenda || '',
    accesorios: Boolean(crudo.cuotas?.accesorios),
  }

  // El descuento pagando en efectivo, en % (0 = sin descuento). Sin la
  // migracion del descuento la base no lo trae: queda en 0.
  const efectivo = {
    celulares: Number(crudo.efectivo?.celulares) || 0,
    accesorios: Number(crudo.efectivo?.accesorios) || 0,
  }

  // Lo que lleva la lista para compartir por WhatsApp (ver servicios/lista.js).
  const lista = opcionesDeLista(crudo.lista)

  // Mantenimiento vencido sin pago registrado: el catalogo se muestra sin
  // fotos (no las manda la base) y sin botones que anden. Sin la migracion
  // del catalogo suspendido la base no lo trae: queda en false.
  const suspendido = crudo.suspendido === true

  return { suspendido, cotizacion, cuotas, efectivo, lista, celulares, accesorios: ordenarLotes([...accesorios, ...combos]) }
}
