import type * as z from 'zod/mini'
import { respuestas } from './modelo'
import type { Anulacion, CambioEstado, Clasificacion, Correccion, DatosPersonales, Llamado } from './modelo'

export const eventoSesionVencida = 'triurg:sesion-vencida'

/** Conserva el mensaje del servidor y señala los campos que requieren cambios. */
export class SolicitudError extends Error {
  constructor(
    readonly estado: number,
    readonly campos: Record<string, string>,
    mensaje: string,
  ) {
    super(mensaje)
  }
}

const textos: Record<number, string> = {
  400: 'Revisa los datos ingresados.',
  401: 'La sesión no está activa.',
  403: 'Tu perfil no tiene permiso para esta acción.',
  404: 'El ingreso no está disponible.',
  409: 'El registro cambió. Actualiza los datos e inténtalo de nuevo.',
}

async function contenido(respuesta: Response): Promise<unknown> {
  if (!respuesta.headers.get('content-type')?.includes('json')) return undefined

  try {
    const datos: unknown = await respuesta.json()
    return datos
  } catch {
    return undefined
  }
}

async function solicitar(ruta: string, opciones?: RequestInit): Promise<Response> {
  const respuesta = await fetch(`/api/v1${ruta}`, opciones)
  if (respuesta.ok) return respuesta

  if (respuesta.status === 401 && ruta !== '/sesion' && !opciones?.signal?.aborted) {
    window.dispatchEvent(new Event(eventoSesionVencida))
  }

  const error = respuestas.error.safeParse(await contenido(respuesta))
  const detalle = error.success ? error.data : undefined
  throw new SolicitudError(
    respuesta.status,
    detalle?.campos ?? {},
    detalle?.detail ?? textos[respuesta.status] ?? 'Ocurrió un error al consultar el servicio.',
  )
}

export function mensajeError(error: unknown) {
  return error instanceof SolicitudError ? error.message : 'No se pudo conectar. Inténtalo de nuevo.'
}

/** Verifica la forma de una respuesta antes de entregarla a la pantalla. */
async function consultar<T>(ruta: string, formato: z.ZodMiniType<T>, signal?: AbortSignal): Promise<T> {
  const respuesta = await solicitar(ruta, { signal, cache: 'no-store' })
  const resultado = formato.safeParse(await contenido(respuesta))
  if (!resultado.success) {
    throw new SolicitudError(502, {}, 'El servicio devolvió datos en un formato inesperado.')
  }
  return resultado.data
}

/** Prepara el token de seguridad y envía los cambios al servidor. */
async function enviar(ruta: string, metodo: 'POST' | 'PUT' | 'DELETE', datos?: object): Promise<void> {
  const csrf = await consultar('/csrf', respuestas.csrf)
  const headers = new Headers({ [csrf.cabecera]: csrf.token })
  let body: BodyInit | undefined
  if (datos instanceof URLSearchParams) {
    body = datos
  } else if (datos) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(datos)
  }
  await solicitar(ruta, { method: metodo, body, headers })
}

/** Reúne las consultas y acciones disponibles para el personal. */
export const api = {
  sesion: (signal?: AbortSignal) => consultar('/sesion', respuestas.sesion, signal),
  cola: (signal?: AbortSignal) => consultar('/cola', respuestas.cola, signal),
  salaPublica: (signal?: AbortSignal) => consultar('/sala', respuestas.salaPublica, signal),
  ingresos: (filtros: URLSearchParams, signal?: AbortSignal) =>
    consultar(`/ingresos?${filtros}`, respuestas.pagina, signal),
  detalle: (id: number, signal?: AbortSignal) => consultar(`/ingresos/${id}`, respuestas.detalle, signal),
  modulos: (signal?: AbortSignal) => consultar('/modulos', respuestas.modulos, signal),
  registrar: (datos: DatosPersonales) => enviar('/ingresos', 'POST', datos),
  corregir: (id: number, cambio: Correccion) => enviar(`/ingresos/${id}`, 'PUT', cambio),
  clasificar: (id: number, datos: Clasificacion) => enviar(`/ingresos/${id}/triage`, 'PUT', datos),
  cambiarEstado: (id: number, cambio: CambioEstado) => enviar(`/ingresos/${id}/estado`, 'PUT', cambio),
  anular: (id: number, motivo: Anulacion) => enviar(`/ingresos/${id}`, 'DELETE', motivo),
  llamar: (datos: Llamado) => enviar('/cola/llamados', 'POST', datos),
  iniciar: async (usuario: string, clave: string) => {
    await enviar('/sesion', 'POST', new URLSearchParams({ username: usuario, password: clave }))
    return consultar('/sesion', respuestas.sesion)
  },
  salir: () => enviar('/sesion/salir', 'POST'),
}
