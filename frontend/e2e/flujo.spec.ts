import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function iniciarSesion(page: Page, usuario: string, clave: string) {
  await page.goto('/')
  await page.getByLabel('Usuario').fill(usuario)
  await page.getByLabel('Contraseña', { exact: true }).fill(clave)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible()
}

test('permite mostrar y volver a ocultar la contraseña antes de entrar', async ({ page }) => {
  await page.goto('/')
  const clave = page.getByLabel('Contraseña', { exact: true })
  const mostrar = page.getByRole('button', { name: 'Mostrar contraseña' })

  await clave.fill('Contraseña de prueba')
  await expect(clave).toHaveAttribute('type', 'password')
  await mostrar.focus()
  await page.keyboard.press('Enter')
  await expect(clave).toHaveAttribute('type', 'text')
  await expect(clave).toHaveValue('Contraseña de prueba')

  await page.getByRole('button', { name: 'Ocultar contraseña' }).click()
  await expect(clave).toHaveAttribute('type', 'password')
  await expect(clave).toHaveValue('Contraseña de prueba')
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible()
})

test('Admisiones registra, Triage clasifica y Atención llama y egresa', async ({ browser, baseURL }) => {
  const contextos = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ baseURL })))
  const [adm, triage, atencion] = await Promise.all(contextos.map((contexto) => contexto.newPage()))
  const nombre = 'Elena Paciente de Prueba'
  try {
    await iniciarSesion(adm, 'admisiones', 'Demo-adm-2026')
    await adm.getByRole('button', { name: 'Registrar ingreso' }).click()
    const registro = adm.getByRole('dialog', { name: 'Registrar ingreso' })
    await registro.getByLabel('Nombre completo').fill(nombre)
    await registro.getByLabel('Documento').fill('SINTETICO-E2E-1')
    await registro.getByLabel('Edad (años)').fill('30')
    await registro.getByRole('button', { name: 'Registrar ingreso' }).click()
    await expect(adm.getByText('Ingreso registrado.', { exact: true })).toBeVisible()

    await iniciarSesion(triage, 'triage', 'Demo-tri-2026')
    await triage.getByRole('button', { name: 'Clasificación', exact: true }).click()
    await triage
      .getByRole('row', { name: new RegExp(nombre) })
      .getByRole('button', { name: 'Clasificar', exact: true })
      .click()
    const clasificacion = triage.getByRole('dialog', { name: 'Clasificación de triage' })
    await clasificacion.getByLabel('Nivel de triage').selectOption('1')
    await clasificacion.getByLabel('Módulo').selectOption('2')
    await clasificacion.getByLabel('Frecuencia cardíaca (lpm)').fill('82')
    await clasificacion.getByLabel('Frecuencia respiratoria (rpm)').fill('20')
    await clasificacion.getByLabel('Tensión sistólica (mmHg)').fill('118')
    await clasificacion.getByLabel('Tensión diastólica (mmHg)').fill('76')
    await clasificacion.getByLabel('Temperatura (°C)').fill('36.5')
    await clasificacion.getByLabel('Saturación de oxígeno (%)').fill('97')
    await clasificacion.getByRole('button', { name: 'Guardar clasificación' }).click()
    await expect(triage.getByText('Clasificación guardada.', { exact: true })).toBeVisible()

    const siguienteAdm = adm.getByRole('region', { name: 'Siguiente en cola' })
    await expect(siguienteAdm.getByText(nombre)).toBeVisible({ timeout: 12000 })
    await expect(siguienteAdm.getByText('Atención inmediata')).toBeVisible()
    await expect(siguienteAdm.getByRole('button', { name: 'Llamar siguiente' })).toHaveCount(0)

    await iniciarSesion(atencion, 'atencion', 'Demo-ate-2026')
    const siguiente = atencion.getByRole('region', { name: 'Siguiente en cola' })
    await expect(siguiente.getByText(nombre)).toBeVisible()
    await expect(siguiente.getByText('Módulo 2')).toBeVisible()
    await atencion.setViewportSize({ width: 375, height: 812 })
    expect(await atencion.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
    const colaMovil = atencion.getByRole('list', { name: 'Turnos activos por prioridad' })
    await expect(colaMovil.getByText('Módulo 2')).toBeVisible()
    await atencion.keyboard.press('Tab')
    await expect(atencion.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused()
    const accesibilidad = await new AxeBuilder({ page: atencion })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(accesibilidad.violations).toEqual([])
    await siguiente.getByRole('button', { name: 'Llamar siguiente' }).click()
    await atencion.getByRole('dialog').getByRole('button', { name: 'Iniciar atención' }).click()
    await expect(atencion.getByText('Atención iniciada.', { exact: true })).toBeVisible()
    await atencion.getByRole('button', { name: 'En atención', exact: true }).click()
    const fila = atencion.getByRole('row', { name: new RegExp(nombre) })
    await fila.getByRole('button', { name: 'Registrar egreso' }).click()
    await atencion.getByRole('dialog').getByRole('button', { name: 'Registrar egreso' }).click()
    await expect(atencion.getByText('Egreso registrado.', { exact: true })).toBeVisible()
    await atencion.getByRole('button', { name: 'Trazabilidad', exact: true }).click()
    await atencion.getByLabel('Nombre o documento').fill('SINTETICO-E2E-1')
    await atencion.getByRole('button', { name: 'Buscar' }).click()
    await atencion.getByRole('button', { name: `Ver detalle de ${nombre}` }).click()
    const detalle = atencion.getByRole('dialog', { name: 'Detalle del ingreso' })
    await expect(detalle.getByText('Inicio de atención', { exact: true })).toBeVisible()
    await expect(detalle.getByText('Egreso registrado', { exact: true })).toBeVisible()
  } finally {
    await Promise.all(contextos.map((contexto) => contexto.close()))
  }
})
