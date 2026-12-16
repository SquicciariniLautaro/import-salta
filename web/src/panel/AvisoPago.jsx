// panel/AvisoPago.jsx
// El aviso del mantenimiento del sistema: la franja de arriba del panel, la
// ventana con los datos para transferir, la pantalla de panel suspendido y el
// boton para registrar el pago (que solo ve el usuario de Lambda).

import { useState } from 'react'
import toast from 'react-hot-toast'
import { confirmarPagoServicio } from '../apiAdmin.js'
import Modal, { Confirmar } from '../componentes/Modal.jsx'
import Pie from '../componentes/Pie.jsx'
import { pesos } from '../formato.js'
import { NEGOCIO } from '../negocio.js'
import { datosDeTransferencia, diaMes, enlaceComprobante, estadoDelServicio, vencimientoSiguiente } from '../servicios/mantenimiento.js'
import { useAccion } from './useAccion.js'

async function copiar(nombre, valor) {
  try {
    await navigator.clipboard.writeText(valor)
    toast.success(`${nombre} copiado`)
  } catch {
    toast.error('No se pudo copiar')
  }
}

// Cuanto hay que pagar, a donde transferir y el boton para mandar el comprobante.
function DatosDePago({ servicio, monto }) {
  const comprobante = enlaceComprobante(servicio, NEGOCIO.nombre)
  return (
    <>
      {monto !== null && (
        <p className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-neutral-100 px-3 py-2.5 text-sm">
          <span className="text-neutral-600">Mantenimiento</span>
          <span className="text-base font-semibold">{pesos(monto)}</span>
        </p>
      )}
      <h3 className="mt-4 text-xs font-medium text-neutral-600">Datos para transferir</h3>
      <dl className="mt-1 divide-y divide-neutral-200 text-sm">
        {datosDeTransferencia(servicio).map(([nombre, valor, copiable]) => (
          <div key={nombre} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
            <dt className="shrink-0 text-neutral-500">{nombre}</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 text-right font-medium break-all">{valor}</span>
              {copiable && (
                <button type="button" className="boton boton-claro boton-chico shrink-0" aria-label={`Copiar ${nombre}`} onClick={() => copiar(nombre, valor)}>
                  Copiar
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-neutral-500">Cuando hagas la transferencia, mandale el comprobante a Lambda para que registre el pago.</p>
      {comprobante && (
        <a href={comprobante} target="_blank" rel="noopener noreferrer" className="boton boton-verde mt-3 w-full">
          Mandar el comprobante por WhatsApp
        </a>
      )}
    </>
  )
}

// Solo para el usuario de Lambda: como viene el pago y el boton para
// registrarlo. La base rechaza a cualquier otro usuario aunque lo llame a mano.
export function RegistrarPago({ servicio, alComprobar }) {
  const [preguntar, setPreguntar] = useState(false)
  if (!servicio.puede_cobrar) return null

  const { etapa, vence, monto } = estadoDelServicio(servicio)
  const siguiente = vencimientoSiguiente(servicio.vence)
  const estado = {
    al_dia: `Al día. El próximo pago vence el ${vence}.`,
    aviso: `Falta registrar el pago que vence el ${vence}. El cliente está viendo el aviso.`,
    suspendido: `Falta registrar el pago que venció el ${vence}. El cliente tiene el panel suspendido y el catálogo sin funcionar.`,
  }[etapa]

  async function registrar() {
    const nuevo = await confirmarPagoServicio(servicio.vence)
    toast.success(`Pago registrado. Vence el ${diaMes(nuevo.vence)}`)
    // El pago ya quedo: si falla esta lectura, el panel se actualiza solo despues.
    await alComprobar().catch(() => {})
  }

  return (
    <section className="tarjeta mb-3 flex flex-col gap-3 p-3 text-sm sm:flex-row sm:items-center" aria-label="Cobro del mantenimiento">
      <p className="min-w-0 flex-1 text-neutral-700">
        <span className="block text-xs text-neutral-500">Mantenimiento · solo lo ves vos</span>
        {estado}
      </p>
      <button type="button" className={`boton shrink-0 ${etapa === 'al_dia' ? 'boton-claro' : 'boton-verde'}`} onClick={() => setPreguntar(true)}>
        Registrar el pago
      </button>
      {preguntar && (
        <Confirmar titulo="Registrar el pago" textoBoton="Sí, me llegó" alConfirmar={registrar} alCerrar={() => setPreguntar(false)}>
          <p>
            ¿Te llegó el pago{monto !== null && <> de {pesos(monto)}</>} del vencimiento del {vence}?
          </p>
          <p className="mt-2">
            Se suma un mes: el próximo vencimiento pasa al <strong>{diaMes(siguiente)}</strong>.
            {etapa === 'suspendido' &&
              (siguiente < servicio.hoy
                ? ' Como debe más de un mes, el panel y el catálogo van a seguir suspendidos hasta que registres el que sigue.'
                : ' El panel y el catálogo del cliente se vuelven a habilitar.')}
          </p>
        </Confirmar>
      )}
    </section>
  )
}

// La franja de arriba del panel, en los dias previos al vencimiento. El ultimo
// dia pasa a rojo, no se puede cerrar y la ventana se abre sola al entrar.
export function AvisoPago({ servicio }) {
  const { etapa, faltan, vence, suspende, monto } = estadoDelServicio(servicio)
  const ultimoDia = faltan === 0
  const [ventana, setVentana] = useState(ultimoDia && !servicio.puede_cobrar)
  const [cerrado, setCerrado] = useState(false)
  if (etapa !== 'aviso') return null

  const consecuencia = `Si no se registra el pago, el ${suspende} el panel queda suspendido y el catálogo deja de funcionar.`

  return (
    <>
      {(ultimoDia || !cerrado) && (
        <div
          className={`mb-3 flex flex-col gap-3 rounded-xl border p-3 text-sm sm:flex-row sm:items-center ${
            ultimoDia ? 'border-red-600 bg-red-100 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <p className="min-w-0 flex-1">
            <span className="font-semibold">
              {ultimoDia
                ? 'Hoy es el último día para pagar el mantenimiento del sistema.'
                : `Tenés hasta el ${vence} para pagar el mantenimiento del sistema (${faltan === 1 ? 'falta 1 día' : `faltan ${faltan} días`}).`}
            </span>{' '}
            {consecuencia}
          </p>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="boton boton-oscuro flex-1" onClick={() => setVentana(true)}>
              Ver datos de pago
            </button>
            {!ultimoDia && (
              <button type="button" className="boton boton-fantasma" onClick={() => setCerrado(true)}>
                Cerrar
              </button>
            )}
          </div>
        </div>
      )}

      {ventana && (
        <Modal titulo="Mantenimiento del sistema" alCerrar={() => setVentana(false)}>
          <p className="text-sm text-neutral-700">
            {ultimoDia ? 'Hoy es el último día para pagar.' : `Vence el ${vence}.`} {consecuencia}
          </p>
          <DatosDePago servicio={servicio} monto={monto} />
          <button type="button" className="boton boton-claro mt-3 w-full" onClick={() => setVentana(false)}>
            Entendido
          </button>
        </Modal>
      )}
    </>
  )
}

// Reemplaza a todo el panel desde el dia siguiente al vencimiento.
// "alComprobar" vuelve a preguntarle a la base y devuelve el estado nuevo.
export function PanelSuspendido({ servicio, alComprobar, alSalir }) {
  const { vence, monto } = estadoDelServicio(servicio)
  const [ocupado, ejecutar] = useAccion()

  function comprobar() {
    ejecutar(async () => {
      const nuevo = await alComprobar()
      if (nuevo?.suspendido) toast.error('Todavía no se registró el pago')
    })
  }

  return (
    <div className="flex min-h-screen flex-col bg-negro">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-3 py-6">
        <RegistrarPago servicio={servicio} alComprobar={alComprobar} />
        <div className="tarjeta p-5">
          <p className="text-xs text-neutral-500">{NEGOCIO.nombre} · Panel</p>
          <h1 className="mt-1 text-xl font-semibold text-red-700">Panel suspendido por falta de pago</h1>
          <p className="mt-2 text-sm text-neutral-700">
            El mantenimiento del sistema venció el {vence} y no se registró el pago. Hasta que se registre no se puede ver el stock, vender, cargar ni modificar
            nada, y el catálogo no funciona: no se ven las fotos y los botones no llevan a ningún lado.
          </p>
          <p className="mt-2 text-sm text-neutral-700">Tus datos están guardados: cuando se registre el pago, el panel y el catálogo vuelven a funcionar como antes.</p>
          <DatosDePago servicio={servicio} monto={monto} />
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
            <button type="button" className="boton boton-oscuro" disabled={ocupado} onClick={comprobar}>
              {ocupado ? 'Comprobando...' : 'Ya pagué, comprobar'}
            </button>
            <button type="button" className="boton boton-fantasma" onClick={alSalir}>
              Salir
            </button>
          </div>
        </div>
      </main>
      <Pie />
    </div>
  )
}
