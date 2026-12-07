import * as z from 'zod/mini'

export type Vista = 'cola' | 'ingresos' | 'historial'
export const estadosIngreso = [
  'PENDIENTE_TRIAGE',
  'EN_ESPERA',
  'EN_ATENCION',
  'EGRESADO',
  'RETIRADO',
  'ANULADO',
] as const

const perfil = z.enum(['ADMISIONES', 'TRIAGE', 'ATENCION'])
const estado = z.enum(estadosIngreso)
const instante = z.iso.datetime({ offset: true })
const nivelTriage = z.literal([1, 2, 3, 4, 5])
const sesion = z.object({ usuario: z.string(), perfil })
const modulo = z.object({ id: z.int(), nombre: z.string() })
const datosPersonales = z.object({ nombre: z.string(), documento: z.string(), edad: z.int() })
const signos = z.object({
  fc: z.nullable(z.int()),
  fr: z.nullable(z.int()),
  sistolica: z.nullable(z.int()),
  diastolica: z.nullable(z.int()),
  temperatura: z.nullable(z.number()),
  saturacion: z.nullable(z.int()),
})

const ingreso = z.extend(datosPersonales, {
  id: z.int(),
  turno: z.string(),
  legadoId: z.nullable(z.string()),
  llegada: instante,
  estado,
  nivel: z.nullable(nivelTriage),
  modulo: z.nullable(modulo),
  signos,
  legadoIncompleto: z.boolean(),
  observaciones: z.nullable(z.string()),
  version: z.int(),
})

const evento = z.object({
  fecha: instante,
  operador: z.string(),
  tipo: z.string(),
  estado,
  nivel: z.nullable(nivelTriage),
  detalle: z.nullable(z.string()),
})

const detalle = z.object({ ingreso, historial: z.array(evento) })
const pagina = z.object({ elementos: z.array(ingreso), pagina: z.int(), hayMas: z.boolean() })

const turno = z.object({
  id: z.int(),
  turno: z.string(),
  nombre: z.string(),
  llegada: instante,
  nivel: nivelTriage,
  modulo: z.nullable(modulo),
  limiteMinutos: z.int(),
  esperaMinutos: z.int(),
  tiempoCumplido: z.boolean(),
  version: z.int(),
})

const cola = z.object({ elementos: z.array(turno), siguiente: z.nullable(turno), actualizadoEn: instante })
const turnoPublico = z.object({ turno: z.string(), modulo: z.nullable(z.string()) })
const salaPublica = z.object({
  enEspera: z.array(turnoPublico),
  llamados: z.array(turnoPublico),
  actualizadoEn: instante,
})

/** Describe lo que devuelve la API para comprobar los datos antes de mostrarlos. */
export const respuestas = {
  sesion,
  modulos: z.array(modulo),
  pagina,
  detalle,
  cola,
  salaPublica,
  csrf: z.object({ cabecera: z.string(), token: z.string() }),
  error: z.object({ detail: z.optional(z.string()), campos: z.optional(z.record(z.string(), z.string())) }),
}

export type Perfil = z.infer<typeof perfil>
export type Estado = z.infer<typeof estado>
export type Sesion = z.infer<typeof sesion>
export type Modulo = z.infer<typeof modulo>
export type DatosPersonales = z.infer<typeof datosPersonales>
export type Ingreso = z.infer<typeof ingreso>
export type Detalle = z.infer<typeof detalle>
export type Pagina = z.infer<typeof pagina>
export type Turno = z.infer<typeof turno>
export type Cola = z.infer<typeof cola>
export type SalaParaPacientes = z.infer<typeof salaPublica>
export type TurnoPublico = z.infer<typeof turnoPublico>

type ConVersion = { version: number }

/** Datos que la interfaz envía al completar el formulario de triage. */
export type Clasificacion = ConVersion & {
  nivel: number
  moduloId: number
  fc: number
  fr: number
  sistolica: number
  diastolica: number
  temperatura: number
  saturacion: number
}

export type Correccion = ConVersion & { datos: DatosPersonales }
export type CambioEstado = ConVersion & { estado: 'RETIRADO' | 'EGRESADO' }
export type Anulacion = ConVersion & { motivo: string }
export type Llamado = ConVersion & { ingresoId: number; moduloId?: number }

export function esEstado(valor: string): valor is Estado {
  return estadosIngreso.some((estado) => estado === valor)
}

export const nombresPerfil: Record<Perfil, string> = {
  ADMISIONES: 'Admisiones',
  TRIAGE: 'Triage',
  ATENCION: 'Atención',
}

export const estados: Record<Estado, string> = {
  PENDIENTE_TRIAGE: 'Pendiente de triage',
  EN_ESPERA: 'En espera',
  EN_ATENCION: 'En atención',
  EGRESADO: 'Egresado',
  RETIRADO: 'Retirado sin atención',
  ANULADO: 'Anulado',
}

export const niveles = ['I', 'II', 'III', 'IV', 'V'] as const
export const etiquetasEvento: Record<string, string> = {
  INGRESO: 'Ingreso registrado',
  CORRECCION: 'Datos corregidos',
  TRIAGE: 'Clasificación de triage',
  RECLASIFICACION: 'Reclasificación de triage',
  LLAMADO: 'Inicio de atención',
  EGRESADO: 'Egreso registrado',
  RETIRADO: 'Retiro sin atención',
  ANULACION: 'Ingreso anulado',
  IMPORTACION: 'Importado del legado',
}

const horaBogota = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const fechaBogota = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

/** Muestra la hora de Bogotá sin depender de la zona horaria del equipo. */
export function hora(iso: string) {
  return horaBogota.format(new Date(iso))
}

/** Formatea la fecha para las pantallas de urgencias y trazabilidad. */
export function fecha(iso: string) {
  return fechaBogota.format(new Date(iso))
}

/** Presenta la espera en minutos, horas o días según lo que haya transcurrido. */
export function duracion(minutos: number) {
  if (minutos < 60) return `${minutos} min`
  if (minutos < 1440) return `${Math.floor(minutos / 60)} h ${minutos % 60} min`
  return `${Math.floor(minutos / 1440)} d ${Math.floor((minutos % 1440) / 60)} h`
}
