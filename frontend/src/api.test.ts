import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => vi.unstubAllGlobals())

/** Comprueba la frontera entre lo que envía el servidor y lo que usa la interfaz. */
describe('Respuestas de urgencias', () => {
  it('acepta una cola vacía con su hora de actualización', async () => {
    const cola = { elementos: [], siguiente: null, actualizadoEn: '2026-03-06T12:00:00.123456Z' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(cola)))
    await expect(api.cola()).resolves.toEqual(cola)
  })

  it('rechaza una respuesta con un turno incompleto', async () => {
    const respuesta = {
      elementos: [{ nombre: 'Paciente de prueba', nivel: 'I' }],
      siguiente: null,
      actualizadoEn: '2026-03-06T12:00:00Z',
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(respuesta)))
    await expect(api.cola()).rejects.toMatchObject({ estado: 502 })
  })

  it('conserva los mensajes de campo que devuelve el servidor', async () => {
    const error = { detail: 'Revisa los datos.', campos: { nivel: 'Selecciona un nivel.' } }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(error, { status: 400 })))
    await expect(api.cola()).rejects.toMatchObject({
      estado: 400,
      message: error.detail,
      campos: error.campos,
    })
  })
})
