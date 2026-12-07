import { Eye, EyeOff, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, InputHTMLAttributes, ReactNode, SyntheticEvent } from 'react'
import { mensajeError, SolicitudError } from './api'
import { niveles } from './modelo'
import type { Ingreso, Modulo } from './modelo'

/** Abre una ventana de trabajo y devuelve el foco al control de origen al cerrarla. */
export function Dialogo({
  titulo,
  cerrar,
  children,
}: {
  titulo: string
  cerrar: () => void
  children: ReactNode
}) {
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
    <dialog
      ref={ref}
      aria-labelledby={tituloId}
      onCancel={(evento) => {
        evento.preventDefault()
        cerrar()
      }}
    >
      <div className="dialogo-cabecera">
        <h2 id={tituloId}>{titulo}</h2>
        <button type="button" className="boton-icono" aria-label="Cerrar" onClick={cerrar}>
          <X aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  )
}

type CampoProps = InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: string
  error?: string
  accion?: (id: string) => ReactNode
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

/** Vincula el mensaje visible al campo para que también pueda leerse con ayudas de acceso. */
function useValidacion(error?: string) {
  const id = useId()
  const [nativo, setNativo] = useState('')
  const mensaje = error || nativo

  function validar(evento: SyntheticEvent<Control>) {
    const validez = evento.currentTarget.validity
    setNativo(validez.valid ? '' : validez.valueMissing ? 'Completa este campo.' : 'Ingresa un valor válido.')
  }

  return {
    mensaje,
    idError: id + '-error',
    control: {
      id,
      'aria-invalid': Boolean(mensaje),
      'aria-describedby': mensaje ? id + '-error' : undefined,
      onBlur: validar,
      onInvalid: validar,
      onChange: (evento: SyntheticEvent<Control>) => {
        if (nativo) validar(evento)
      },
    },
  }
}

export function Campo({ etiqueta, error, accion, ...props }: CampoProps) {
  const { control, mensaje, idError } = useValidacion(error)
  const entrada = <input {...props} {...control} />
  return (
    <div className="campo">
      <label htmlFor={control.id}>{etiqueta}</label>
      {accion ? (
        <div className="campo-con-accion">
          {entrada}
          {accion(control.id)}
        </div>
      ) : (
        entrada
      )}
      {mensaje && (
        <span id={idError} className="error-campo">
          {mensaje}
        </span>
      )}
    </div>
  )
}

/** Empieza con la contraseña oculta y permite verla sin perder lo escrito. */
export function CampoContrasena() {
  const [visible, setVisible] = useState(false)
  const texto = visible ? 'Ocultar' : 'Mostrar'
  const Icono = visible ? EyeOff : Eye

  return (
    <Campo
      etiqueta="Contraseña"
      name="clave"
      type={visible ? 'text' : 'password'}
      autoComplete="current-password"
      autoCapitalize="none"
      spellCheck={false}
      required
      accion={(id) => (
        <button
          type="button"
          className="boton boton-secundario"
          aria-label={`${texto} contraseña`}
          aria-controls={id}
          onClick={() => setVisible((vista) => !vista)}
        >
          <Icono size={17} aria-hidden="true" /> {texto}
        </button>
      )}
    />
  )
}

export function SelectorModulo({
  modulos,
  inicial,
  error,
}: {
  modulos: Modulo[]
  inicial?: number
  error?: string
}) {
  const { control, mensaje, idError } = useValidacion(error)
  return (
    <div className="campo">
      <label htmlFor={control.id}>Módulo</label>
      <select name="moduloId" required defaultValue={inicial ?? ''} {...control}>
        <option value="">Selecciona un módulo</option>
        {modulos.map((modulo) => (
          <option key={modulo.id} value={modulo.id}>
            {modulo.nombre}
          </option>
        ))}
      </select>
      {mensaje && (
        <span id={idError} className="error-campo">
          {mensaje}
        </span>
      )}
    </div>
  )
}

/** Envía los datos una vez y muestra lo que debe revisarse si el servidor los rechaza. */
export function Formulario({
  children,
  boton,
  cerrar,
  guardar,
  peligro = false,
  descripcion,
}: {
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
      {error && (
        <p className="aviso error" role="alert">
          {error}
        </p>
      )}
      <div className="dialogo-acciones">
        <button type="button" className="boton boton-secundario" onClick={cerrar}>
          Cancelar
        </button>
        <button
          type="submit"
          className={`boton ${peligro ? 'boton-peligro' : 'boton-principal'}`}
          disabled={guardando}
        >
          {guardando ? 'Guardando…' : boton}
        </button>
      </div>
    </form>
  )
}

/** Pide los datos de identificación para registrar o corregir una visita. */
export function DatosIngreso({ ingreso, errores }: { ingreso?: Ingreso; errores: Record<string, string> }) {
  return (
    <>
      <Campo
        name="nombre"
        etiqueta="Nombre completo"
        required
        maxLength={180}
        defaultValue={ingreso?.nombre}
        error={errores.nombre ?? errores['datos.nombre']}
      />
      <div className="campos-en-fila">
        <Campo
          name="documento"
          etiqueta="Documento"
          required
          maxLength={40}
          defaultValue={ingreso?.documento}
          error={errores.documento ?? errores['datos.documento']}
        />
        <Campo
          name="edad"
          etiqueta="Edad (años)"
          type="number"
          required
          min={0}
          max={2147483647}
          defaultValue={ingreso?.edad}
          error={errores.edad ?? errores['datos.edad']}
        />
      </div>
    </>
  )
}

/** Reúne el nivel, el módulo y los signos necesarios para guardar el triage. */
export function DatosTriage({
  ingreso,
  modulos,
  errores,
}: {
  ingreso: Ingreso
  modulos: Modulo[]
  errores: Record<string, string>
}) {
  const { control, mensaje, idError } = useValidacion(errores.nivel)
  const signos = ingreso.signos
  return (
    <>
      <div className="campos-en-fila">
        <div className="campo">
          <label htmlFor={control.id}>Nivel de triage</label>
          <select name="nivel" required defaultValue={ingreso.nivel ?? ''} {...control}>
            <option value="">Selecciona un nivel</option>
            {niveles.map((nivel, i) => (
              <option key={nivel} value={i + 1}>
                {nivel}
              </option>
            ))}
          </select>
          {mensaje && (
            <span id={idError} className="error-campo">
              {mensaje}
            </span>
          )}
        </div>
        <SelectorModulo modulos={modulos} inicial={ingreso.modulo?.id} error={errores.moduloId} />
      </div>
      <fieldset>
        <legend>Signos vitales obligatorios</legend>
        <div className="campos-en-fila">
          <Campo
            name="fc"
            etiqueta="Frecuencia cardíaca (lpm)"
            type="number"
            required
            min={1}
            defaultValue={signos.fc ?? undefined}
            error={errores.fc}
          />
          <Campo
            name="fr"
            etiqueta="Frecuencia respiratoria (rpm)"
            type="number"
            required
            min={1}
            defaultValue={signos.fr ?? undefined}
            error={errores.fr}
          />
          <Campo
            name="sistolica"
            etiqueta="Tensión sistólica (mmHg)"
            type="number"
            required
            min={1}
            defaultValue={signos.sistolica ?? undefined}
            error={errores.sistolica}
          />
          <Campo
            name="diastolica"
            etiqueta="Tensión diastólica (mmHg)"
            type="number"
            required
            min={1}
            defaultValue={signos.diastolica ?? undefined}
            error={errores.diastolica}
          />
          <Campo
            name="temperatura"
            etiqueta="Temperatura (°C)"
            type="number"
            required
            step={0.01}
            defaultValue={signos.temperatura ?? undefined}
            error={errores.temperatura}
          />
          <Campo
            name="saturacion"
            etiqueta="Saturación de oxígeno (%)"
            type="number"
            required
            min={0}
            max={100}
            defaultValue={signos.saturacion ?? undefined}
            error={errores.saturacion}
          />
        </div>
      </fieldset>
    </>
  )
}

export function Motivo({ error }: { error?: string }) {
  const { control, mensaje, idError } = useValidacion(error)
  return (
    <div className="campo">
      <label htmlFor={control.id}>Motivo de la anulación</label>
      <textarea name="motivo" rows={3} required maxLength={500} {...control} />
      {mensaje && (
        <span className="error-campo" id={idError}>
          {mensaje}
        </span>
      )}
    </div>
  )
}
