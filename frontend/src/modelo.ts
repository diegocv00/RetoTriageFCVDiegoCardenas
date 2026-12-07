export type Perfil = 'ADMISIONES' | 'TRIAGE' | 'ATENCION'
export type Vista = 'cola' | 'ingresos' | 'historial'
export type Estado = 'PENDIENTE_TRIAGE' | 'EN_ESPERA' | 'EN_ATENCION' | 'EGRESADO' | 'RETIRADO' | 'ANULADO'
export type Sesion = { usuario: string; perfil: Perfil }
export type Modulo = { id: number; nombre: string }
export type DatosPersonales = { nombre: string; documento: string; edad: number }
export type Signos = {
  fc: number | null
  fr: number | null
  sistolica: number | null
  diastolica: number | null
  temperatura: number | null
  saturacion: number | null
}
export type Ingreso = DatosPersonales & {
  id: number
  turno: string
  legadoId: string | null
  llegada: string
  estado: Estado
  nivel: number | null
  modulo: Modulo | null
  signos: Signos
  legadoIncompleto: boolean
  observaciones: string | null
  version: number
}
export type Evento = {
  fecha: string
  operador: string
  tipo: string
  estado: Estado
  nivel: number | null
  detalle: string | null
}
export type Detalle = { ingreso: Ingreso; historial: Evento[] }
export type Pagina = { elementos: Ingreso[]; pagina: number; hayMas: boolean }
export type Turno = {
  id: number
  turno: string
  nombre: string
  llegada: string
  nivel: number
  modulo: Modulo | null
  limiteMinutos: number
  esperaMinutos: number
  tiempoCumplido: boolean
  version: number
}
export type Cola = { elementos: Turno[]; siguiente: Turno | null; actualizadoEn: string }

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
  timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const fechaBogota = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric',
})

export function hora(iso: string) {
  return horaBogota.format(new Date(iso))
}

export function fecha(iso: string) {
  return fechaBogota.format(new Date(iso))
}

export function duracion(minutos: number) {
  if (minutos < 60) return `${minutos} min`
  if (minutos < 1440) return `${Math.floor(minutos / 60)} h ${minutos % 60} min`
  return `${Math.floor(minutos / 1440)} d ${Math.floor((minutos % 1440) / 60)} h`
}
