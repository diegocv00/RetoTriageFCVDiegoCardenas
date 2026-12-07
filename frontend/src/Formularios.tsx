import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import { mensajeError, SolicitudError } from './api'
import { niveles } from './modelo'
import type { Ingreso, Modulo } from './modelo'

export function Dialogo({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const tituloId = useId()
  useEffect(() => {
    const dialogo = ref.current!
    const anterior = document.activeElement
    dialogo.showModal()
    return () => {
      dialogo.close()
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus()
    }
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={tituloId} onCancel={evento => { evento.preventDefault(); cerrar() }}>
      <div className="dialogo-cabecera">
        <h2 id={tituloId}>{titulo}</h2>
        <button type="button" className="boton-icono" aria-label="Cerrar" onClick={cerrar}><X aria-hidden="true" /></button>
      </div>
      {children}
    </dialog>
  )
}

type CampoProps = InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; error?: string }

export function Campo({ etiqueta, error, ...props }: CampoProps) {
  const id = useId()
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input id={id} {...props} aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined} />
      {error && <span id={id + '-error'} className="error-campo">{error}</span>}
    </div>
  )
}

export function SelectorModulo({ modulos, inicial, error }: { modulos: Modulo[]; inicial?: number; error?: string }) {
  const id = useId()
  return (
    <div className="campo">
      <label htmlFor={id}>Módulo</label>
      <select id={id} name="moduloId" required defaultValue={inicial ?? ''} aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}>
        <option value="">Selecciona un módulo</option>
        {modulos.map(modulo => <option key={modulo.id} value={modulo.id}>{modulo.nombre}</option>)}
      </select>
      {error && <span id={id + '-error'} className="error-campo">{error}</span>}
    </div>
  )
}

export function Formulario({ children, boton, cerrar, guardar, peligro = false, descripcion }: {
  children?: (errores: Record<string, string>) => ReactNode
  boton: string
  cerrar: () => void
  guardar: (datos: FormData) => Promise<void>
  peligro?: boolean
  descripcion?: string
}) {
  const [error, setError] = useState('')
  const [campos, setCampos] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (guardando) return
    setGuardando(true)
    setError('')
    setCampos({})
    try {
      await guardar(new FormData(evento.currentTarget))
    } catch (causa) {
      setError(mensajeError(causa))
      if (causa instanceof SolicitudError) setCampos(causa.campos)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="dialogo-formulario">
      {descripcion && <p className="texto-secundario">{descripcion}</p>}
      {children?.(campos)}
      {error && <p className="aviso error" role="alert">{error}</p>}
      <div className="dialogo-acciones">
        <button type="button" className="boton boton-secundario" onClick={cerrar}>Cancelar</button>
        <button type="submit" className={`boton ${peligro ? 'boton-peligro' : 'boton-principal'}`} disabled={guardando}>
          {guardando ? 'Guardando…' : boton}
        </button>
      </div>
    </form>
  )
}

export function DatosIngreso({ ingreso, errores }: { ingreso?: Ingreso; errores: Record<string, string> }) {
  return <>
    <Campo name="nombre" etiqueta="Nombre completo" required maxLength={180} defaultValue={ingreso?.nombre}
      error={errores.nombre ?? errores['datos.nombre']} />
    <div className="campos-en-fila">
      <Campo name="documento" etiqueta="Documento" required maxLength={40} defaultValue={ingreso?.documento}
        error={errores.documento ?? errores['datos.documento']} />
      <Campo name="edad" etiqueta="Edad (años)" type="number" required min={0} max={2147483647} defaultValue={ingreso?.edad}
        error={errores.edad ?? errores['datos.edad']} />
    </div>
  </>
}

export function DatosTriage({ ingreso, modulos, errores }: {
  ingreso: Ingreso; modulos: Modulo[]; errores: Record<string, string>
}) {
  const idNivel = useId()
  const signos = ingreso.signos
  return <>
    <div className="campos-en-fila">
      <div className="campo">
        <label htmlFor={idNivel}>Nivel de triage</label>
        <select id={idNivel} name="nivel" required defaultValue={ingreso.nivel ?? ''} aria-invalid={!!errores.nivel}
          aria-describedby={errores.nivel ? idNivel + '-error' : undefined}>
          <option value="">Selecciona un nivel</option>
          {niveles.map((nivel, i) => <option key={nivel} value={i + 1}>{nivel}</option>)}
        </select>
        {errores.nivel && <span id={idNivel + '-error'} className="error-campo">{errores.nivel}</span>}
      </div>
      <SelectorModulo modulos={modulos} inicial={ingreso.modulo?.id} error={errores.moduloId} />
    </div>
    <fieldset>
      <legend>Signos vitales obligatorios</legend>
      <div className="campos-en-fila">
        <Campo name="fc" etiqueta="Frecuencia cardíaca (lpm)" type="number" required min={1}
          defaultValue={signos.fc ?? undefined} error={errores.fc} />
        <Campo name="fr" etiqueta="Frecuencia respiratoria (rpm)" type="number" required min={1}
          defaultValue={signos.fr ?? undefined} error={errores.fr} />
        <Campo name="sistolica" etiqueta="Tensión sistólica (mmHg)" type="number" required min={1}
          defaultValue={signos.sistolica ?? undefined} error={errores.sistolica} />
        <Campo name="diastolica" etiqueta="Tensión diastólica (mmHg)" type="number" required min={1}
          defaultValue={signos.diastolica ?? undefined} error={errores.diastolica} />
        <Campo name="temperatura" etiqueta="Temperatura (°C)" type="number" required step={0.01}
          defaultValue={signos.temperatura ?? undefined} error={errores.temperatura} />
        <Campo name="saturacion" etiqueta="Saturación de oxígeno (%)" type="number" required min={0} max={100}
          defaultValue={signos.saturacion ?? undefined} error={errores.saturacion} />
      </div>
    </fieldset>
  </>
}

export function Motivo({ error }: { error?: string }) {
  const id = useId()
  return <div className="campo">
    <label htmlFor={id}>Motivo de la anulación</label>
    <textarea id={id} name="motivo" rows={3} required maxLength={500} aria-invalid={!!error}
      aria-describedby={error ? id + '-error' : undefined} />
    {error && <span className="error-campo" id={id + '-error'}>{error}</span>}
  </div>
}
