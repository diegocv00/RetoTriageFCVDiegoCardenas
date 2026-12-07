import type { Sesion } from './modelo'

type ErrorApi = { detail?: string; campos?: Record<string, string> }
export const eventoSesionVencida = 'triurg:sesion-vencida'

export class SolicitudError extends Error {
  constructor(readonly estado: number, readonly campos: Record<string, string>, mensaje: string) {
    super(mensaje)
  }
}

async function comprobar(respuesta: Response) {
  if (respuesta.ok) return respuesta
  const error: ErrorApi = respuesta.headers.get('content-type')?.includes('json') ? await respuesta.json() : {}
  const textos: Record<number, string> = {
    400: 'Revisa los datos ingresados.',
    401: 'La sesión no está activa.',
    403: 'Tu perfil no tiene permiso para esta acción.',
    404: 'El ingreso no está disponible.',
    409: 'El registro cambió. Actualiza los datos e inténtalo de nuevo.',
  }
  throw new SolicitudError(respuesta.status, error.campos ?? {},
    error.detail ?? textos[respuesta.status] ?? 'Ocurrió un error al consultar el servicio.')
}

export function mensajeError(error: unknown) {
  return error instanceof SolicitudError ? error.message : 'No se pudo conectar. Inténtalo de nuevo.'
}

export async function consultar<T>(ruta: string, signal?: AbortSignal): Promise<T> {
  const respuesta = await fetch(`/api/v1${ruta}`, { signal, cache: 'no-store' })
  if (respuesta.status === 401 && ruta !== '/sesion' && !signal?.aborted) {
    window.dispatchEvent(new Event(eventoSesionVencida))
  }
  await comprobar(respuesta)
  return respuesta.json()
}

async function enviar<T>(ruta: string, metodo: string, datos?: object | URLSearchParams): Promise<T> {
  const csrf = await consultar<{ cabecera: string; token: string }>('/csrf')
  const headers = new Headers({ [csrf.cabecera]: csrf.token })
  let body: BodyInit | undefined
  if (datos instanceof URLSearchParams) {
    body = datos
  } else if (datos) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(datos)
  }
  const respuesta = await fetch(`/api/v1${ruta}`, { method: metodo, body, headers })
  if (respuesta.status === 401 && ruta !== '/sesion') {
    window.dispatchEvent(new Event(eventoSesionVencida))
  }
  await comprobar(respuesta)
  return respuesta.status === 204 ? undefined as T : respuesta.json()
}

export const api = {
  consultar,
  guardar: enviar,
  iniciar: async (usuario: string, clave: string) => {
    await enviar('/sesion', 'POST', new URLSearchParams({ username: usuario, password: clave }))
    return consultar<Sesion>('/sesion')
  },
  salir: () => enviar('/sesion/salir', 'POST'),
}
