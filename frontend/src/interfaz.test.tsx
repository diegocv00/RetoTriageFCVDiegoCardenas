import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AccionesIngreso } from './App'
import { Campo, DatosTriage } from './Formularios'
import { Sala } from './Vistas'
import type { Ingreso, Turno } from './modelo'

const turno: Turno = {
  id: 1,
  turno: 'U-00001',
  nombre: 'Paciente de prueba',
  llegada: '2026-03-06T12:00:00Z',
  nivel: 1,
  modulo: { id: 3, nombre: 'Módulo 3' },
  limiteMinutos: 0,
  esperaMinutos: 0,
  tiempoCumplido: true,
  version: 1,
}
const ingreso: Ingreso = {
  ...turno,
  estado: 'EN_ESPERA',
  documento: 'S-0001',
  edad: 40,
  signos: { fc: null, fr: null, sistolica: null, diastolica: null, temperatura: null, saturacion: null },
  legadoId: null,
  legadoIncompleto: false,
  observaciones: null,
}
const cola = { elementos: [turno], siguiente: turno, actualizadoEn: turno.llegada }

describe('Sala de espera', () => {
  it('presenta el siguiente con el turno, módulo y prioridad y llama el registro que se mostró', async () => {
    const llamar = vi.fn()
    render(<Sala cola={cola} conexion="activa" perfil="ATENCION" refrescar={vi.fn()} llamar={llamar} />)
    const siguiente = within(screen.getByRole('region', { name: 'Siguiente en cola' }))
    expect(siguiente.getByText('U-00001')).toBeVisible()
    expect(siguiente.getByText('Módulo 3')).toBeVisible()
    expect(siguiente.getByText('Atención inmediata')).toBeVisible()
    await userEvent.click(siguiente.getByRole('button', { name: 'Llamar siguiente' }))
    expect(llamar).toHaveBeenCalledWith(turno)
  })

  it('conserva la cola al desconectarse, avisa y bloquea el llamado', async () => {
    const refrescar = vi.fn()
    render(
      <Sala cola={cola} conexion="interrumpida" perfil="ATENCION" refrescar={refrescar} llamar={vi.fn()} />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('La conexión se interrumpió')
    expect(screen.getByRole('button', { name: 'Llamar siguiente' })).toBeDisabled()
    expect(screen.getByRole('table')).toHaveTextContent('Paciente de prueba')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refrescar).toHaveBeenCalledOnce()
  })
})

it('muestra las acciones correspondientes al perfil y al estado del ingreso', () => {
  const { rerender } = render(
    <AccionesIngreso ingreso={ingreso} historial={false} perfil="TRIAGE" abrir={vi.fn()} />,
  )
  expect(screen.getByRole('button', { name: 'Reclasificar' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Corregir' })).toBeNull()
  rerender(<AccionesIngreso ingreso={ingreso} historial={false} perfil="ADMISIONES" abrir={vi.fn()} />)
  expect(screen.getByRole('button', { name: 'Registrar retiro' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Reclasificar' })).toBeNull()
})

it('exige los signos vitales y asocia los mensajes de campo', () => {
  render(
    <DatosTriage
      ingreso={ingreso}
      modulos={[{ id: 3, nombre: 'Módulo 3' }]}
      errores={{ sistolica: 'Revisa la tensión sistólica.' }}
    />,
  )
  for (const etiqueta of [
    /Frecuencia cardíaca/,
    /Frecuencia respiratoria/,
    /Tensión sistólica/,
    /Tensión diastólica/,
    /Temperatura/,
    /Saturación de oxígeno/,
  ]) {
    expect(screen.getByLabelText(etiqueta)).toBeRequired()
  }
  expect(screen.getByLabelText(/Tensión sistólica/)).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText(/Tensión sistólica/)).toHaveAccessibleDescription(
    'Revisa la tensión sistólica.',
  )
})

it('sincroniza el error nativo y su descripción después de validar el campo', async () => {
  render(<Campo etiqueta="Documento" required />)
  const campo = screen.getByLabelText('Documento')
  expect(campo).toHaveAttribute('aria-invalid', 'false')
  fireEvent.invalid(campo)
  expect(campo).toHaveAttribute('aria-invalid', 'true')
  expect(campo).toHaveAccessibleDescription('Completa este campo.')
  await userEvent.type(campo, 'SINTETICO')
  expect(campo).toHaveAttribute('aria-invalid', 'false')
})
