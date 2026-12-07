import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  HeartPulse,
  History,
  LogOut,
  Monitor,
  Plus,
  Search,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api, eventoSesionVencida, mensajeError, SolicitudError } from './api'
import {
  Campo,
  CampoContrasena,
  DatosIngreso,
  DatosTriage,
  Dialogo,
  Formulario,
  Motivo,
  SelectorModulo,
} from './Formularios'
import { esEstado, estados, etiquetasEvento, fecha, hora, niveles, nombresPerfil } from './modelo'
import type {
  Cola,
  DatosPersonales,
  Detalle,
  Estado,
  Ingreso,
  Modulo,
  Pagina,
  Perfil,
  Sesion,
  Turno,
  Vista,
} from './modelo'
import { filtros, ListaIngresos, Nivel, Sala } from './Vistas'

type Accion =
  | { tipo: 'nuevo' }
  | { tipo: 'editar' | 'triage' | 'retirar' | 'egresar' | 'anular' | 'detalle'; ingreso: Ingreso }
  | { tipo: 'llamar'; turno: Turno }

const operaciones: Record<Perfil, string> = {
  ADMISIONES: 'Admisiones',
  TRIAGE: 'Clasificación',
  ATENCION: 'En atención',
}
const filtroInicial: Record<Perfil, Estado | ''> = {
  ADMISIONES: '',
  TRIAGE: 'PENDIENTE_TRIAGE',
  ATENCION: 'EN_ATENCION',
}

/** Recupera la sesión y decide si mostrar el acceso o el tablero del personal. */
export default function App() {
  const [sesion, setSesion] = useState<Sesion | null>(null)
  const [cargando, setCargando] = useState(true)
  const [sesionVencida, setSesionVencida] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    api
      .sesion(ctrl.signal)
      .then(setSesion)
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setCargando(false)
      })
    const alVencer = () => {
      setSesion(null)
      setSesionVencida(true)
    }
    window.addEventListener(eventoSesionVencida, alVencer)
    return () => {
      ctrl.abort()
      window.removeEventListener(eventoSesionVencida, alVencer)
    }
  }, [])

  if (cargando)
    return (
      <main className="pantalla-estado">
        <Marca />
        <p role="status">Comprobando la sesión…</p>
      </main>
    )
  return sesion ? (
    <Tablero sesion={sesion} alSalir={() => setSesion(null)} />
  ) : (
    <Acceso
      vencida={sesionVencida}
      entrar={(datos) => {
        setSesion(datos)
        setSesionVencida(false)
      }}
    />
  )
}

function Marca() {
  return (
    <div className="marca">
      <span className="marca-icono">
        <HeartPulse size={23} aria-hidden="true" />
      </span>
      <div>
        <strong>TRIURG</strong>
        <span>Gestión de urgencias</span>
      </div>
    </div>
  )
}

/** Recoge las credenciales y muestra un mensaje si el acceso falla. */
function Acceso({ entrar, vencida }: { entrar: (sesion: Sesion) => void; vencida: boolean }) {
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function ingresar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setEnviando(true)
    setMensaje('')
    const datos = new FormData(evento.currentTarget)
    try {
      entrar(await api.iniciar(String(datos.get('usuario')).trim(), String(datos.get('clave'))))
    } catch (error) {
      setMensaje(
        error instanceof SolicitudError && error.estado === 401
          ? 'El usuario o la contraseña son incorrectos.'
          : mensajeError(error),
      )
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="acceso">
      <div className="acceso-presentacion">
        <Marca />
        <div className="acceso-titulo">
          <span className="icono-siguiente">
            <HeartPulse aria-hidden="true" />
          </span>
          <p>Servicio de urgencias</p>
          <h1>Gestión de triage y sala de espera</h1>
        </div>
      </div>
      <div className="acceso-formulario">
        <form onSubmit={ingresar} className="tarjeta-acceso" aria-labelledby="titulo-acceso">
          <span className="icono-indicador azul">
            <ShieldCheck aria-hidden="true" />
          </span>
          <h2 id="titulo-acceso">Iniciar sesión</h2>
          <p className="texto-secundario">Ingresa con tu cuenta del servicio.</p>
          {vencida && (
            <p className="aviso advertencia" role="status">
              Tu sesión venció. Ingresa de nuevo para continuar.
            </p>
          )}
          <Campo
            etiqueta="Usuario"
            name="usuario"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={100}
          />
          <CampoContrasena />
          {mensaje && (
            <p className="aviso error" role="alert">
              {mensaje}
            </p>
          )}
          <button className="boton boton-principal" disabled={enviando}>
            {enviando ? 'Ingresando…' : 'Ingresar'}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <a className="acceso-vista-pacientes" href="/sala">
            Ver turnos de la sala de espera
          </a>
        </form>
      </div>
    </main>
  )
}

/** Organiza las pantallas del perfil y mantiene la cola al día mientras está visible. */
function Tablero({ sesion, alSalir }: { sesion: Sesion; alSalir: () => void }) {
  const [vista, setVista] = useState<Vista>('cola')
  const [accion, setAccion] = useState<Accion | null>(null)
  const [noticia, setNoticia] = useState('')
  const [errorSalida, setErrorSalida] = useState('')
  const [revision, setRevision] = useState(0)
  const [cola, setCola] = useState<Cola | null>(null)
  const [conexion, setConexion] = useState<'cargando' | 'activa' | 'interrumpida'>('cargando')
  const solicitudCola = useRef<AbortController | null>(null)
  const perfil = sesion.perfil

  const refrescar = useCallback(async () => {
    solicitudCola.current?.abort()
    const ctrl = new AbortController()
    solicitudCola.current = ctrl
    try {
      const datos = await api.cola(ctrl.signal)
      if (!ctrl.signal.aborted) {
        setCola(datos)
        setConexion('activa')
      }
    } catch {
      if (!ctrl.signal.aborted) setConexion('interrumpida')
    }
  }, [])

  useEffect(() => {
    if (vista !== 'cola') return
    const consultarVisible = () => {
      if (document.visibilityState === 'visible') void refrescar()
    }
    const sinConexion = () => {
      solicitudCola.current?.abort()
      setConexion('interrumpida')
    }
    void refrescar()
    const intervalo = window.setInterval(consultarVisible, 5000)
    document.addEventListener('visibilitychange', consultarVisible)
    window.addEventListener('online', consultarVisible)
    window.addEventListener('offline', sinConexion)
    return () => {
      solicitudCola.current?.abort()
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', consultarVisible)
      window.removeEventListener('online', consultarVisible)
      window.removeEventListener('offline', sinConexion)
    }
  }, [vista, refrescar])

  const titulos = { cola: 'Sala de espera', ingresos: operaciones[perfil], historial: 'Trazabilidad' }
  const descripciones = {
    cola: 'Consulta quién espera y cuál es el siguiente turno.',
    ingresos:
      perfil === 'ADMISIONES'
        ? 'Registra ingresos y actualiza los datos de admisión.'
        : perfil === 'TRIAGE'
          ? 'Valora signos vitales y asigna prioridad y módulo.'
          : 'Consulta los pacientes en atención y registra su egreso.',
    historial: 'Busca ingresos y consulta los cambios del paciente desde su llegada.',
  }

  async function salir() {
    setErrorSalida('')
    try {
      await api.salir()
      alSalir()
    } catch (error) {
      if (error instanceof SolicitudError && error.estado === 401) alSalir()
      else setErrorSalida(mensajeError(error))
    }
  }

  function completar(mensaje: string) {
    setAccion(null)
    setNoticia(mensaje)
    setRevision((actual) => actual + 1)
    if (vista === 'cola') void refrescar()
  }

  function navegar(destino: Vista) {
    if (vista === destino) return
    setNoticia('')
    if (destino === 'cola') setConexion('cargando')
    setVista(destino)
  }

  return (
    <div className="aplicacion">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <aside className="barra">
        <Marca />
        <nav aria-label="Secciones de TRIURG">
          <button aria-current={vista === 'cola' ? 'page' : undefined} onClick={() => navegar('cola')}>
            <HeartPulse aria-hidden="true" size={20} /> Sala de espera
          </button>
          <button
            aria-current={vista === 'ingresos' ? 'page' : undefined}
            onClick={() => navegar('ingresos')}
          >
            <ClipboardList aria-hidden="true" size={20} /> {operaciones[perfil]}
          </button>
          <button
            aria-current={vista === 'historial' ? 'page' : undefined}
            onClick={() => navegar('historial')}
          >
            <History aria-hidden="true" size={20} /> Trazabilidad
          </button>
          <a href="/sala">
            <Monitor aria-hidden="true" size={20} /> Vista para pacientes
          </a>
        </nav>
        <div className="barra-pie">
          <span className="perfil-icono">
            <ShieldCheck aria-hidden="true" size={20} />
          </span>
          <div>
            <strong>{nombresPerfil[perfil]}</strong>
            <span>{sesion.usuario}</span>
          </div>
          <button
            className="boton-icono"
            onClick={() => void salir()}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </aside>

      <div className="area">
        <header className="cabecera">
          <span>
            Urgencias <span aria-hidden="true">/</span> <strong>{titulos[vista]}</strong>
          </span>
          {vista === 'cola' && (
            <span className={`conexion ${conexion}`}>
              {conexion === 'interrumpida' ? (
                <WifiOff aria-hidden="true" size={16} />
              ) : (
                <Wifi aria-hidden="true" size={16} />
              )}
              {conexion === 'activa'
                ? 'Conexión activa'
                : conexion === 'cargando'
                  ? 'Conectando'
                  : 'Sin conexión'}
            </span>
          )}
        </header>
        <main id="contenido" tabIndex={-1} className="contenido">
          <div className="titulo-pagina">
            <div>
              <h1>{titulos[vista]}</h1>
              <p>{descripciones[vista]}</p>
            </div>
            {perfil === 'ADMISIONES' && vista !== 'historial' && (
              <button className="boton boton-principal" onClick={() => setAccion({ tipo: 'nuevo' })}>
                <Plus size={19} aria-hidden="true" /> Registrar ingreso
              </button>
            )}
          </div>
          <div role="status">{noticia && <p className="aviso exito">{noticia}</p>}</div>
          {errorSalida && (
            <p role="alert" className="aviso error">
              {errorSalida}
            </p>
          )}
          {vista === 'cola' ? (
            <Sala
              cola={cola}
              conexion={conexion}
              perfil={perfil}
              refrescar={() => void refrescar()}
              llamar={(turno) => setAccion({ tipo: 'llamar', turno })}
            />
          ) : (
            <PanelIngresos
              key={vista}
              historial={vista === 'historial'}
              perfil={perfil}
              revision={revision}
              abrir={setAccion}
            />
          )}
        </main>
      </div>
      {accion && (
        <ModalAccion
          accion={accion}
          cerrar={() => setAccion(null)}
          completar={completar}
          refrescarCola={refrescar}
          colaVigente={conexion === 'activa'}
        />
      )}
    </div>
  )
}

/** Busca ingresos por nombre, documento y estado, y muestra los resultados por página. */
function PanelIngresos({
  historial,
  perfil,
  revision,
  abrir,
}: {
  historial: boolean
  perfil: Perfil
  revision: number
  abrir: (accion: Accion) => void
}) {
  const [texto, setTexto] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [estado, setEstado] = useState<Estado | ''>(historial ? '' : filtroInicial[perfil])
  const [pagina, setPagina] = useState(0)
  const [datos, setDatos] = useState<Pagina | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const ctrl = new AbortController()
    const query = new URLSearchParams({ q: busqueda, pagina: String(pagina) })
    if (estado) query.set('estado', estado)
    setCargando(true)
    setError('')
    api
      .ingresos(query, ctrl.signal)
      .then((resultado) => {
        if (!ctrl.signal.aborted) setDatos(resultado)
      })
      .catch((causa) => {
        if (!ctrl.signal.aborted) setError(mensajeError(causa))
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCargando(false)
      })
    return () => ctrl.abort()
  }, [busqueda, estado, pagina, revision])

  function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setPagina(0)
    setBusqueda(texto.trim())
  }

  return (
    <section className="panel" aria-label={historial ? 'Buscar en el historial' : 'Ingresos'}>
      <form className="filtros" onSubmit={buscar}>
        <div className="campo">
          <label htmlFor="buscar">Nombre o documento</label>
          <input
            id="buscar"
            type="search"
            value={texto}
            maxLength={180}
            onChange={(evento) => setTexto(evento.target.value)}
          />
        </div>
        <div className="campo">
          <label htmlFor="estado">Estado</label>
          <select
            id="estado"
            value={estado}
            onChange={(evento) => {
              const valor = evento.currentTarget.value
              setEstado(esEstado(valor) ? valor : '')
              setPagina(0)
            }}
          >
            {filtros.map((filtro) => (
              <option key={filtro.valor} value={filtro.valor}>
                {filtro.texto}
              </option>
            ))}
          </select>
        </div>
        <button className="boton boton-secundario">
          <Search size={17} aria-hidden="true" /> Buscar
        </button>
      </form>
      {error && (
        <p className="aviso error margen-panel" role="alert">
          {error}
        </p>
      )}
      <ListaIngresos
        elementos={cargando || error ? [] : (datos?.elementos ?? [])}
        cargando={cargando}
        acciones={(ingreso) => (
          <AccionesIngreso ingreso={ingreso} historial={historial} perfil={perfil} abrir={abrir} />
        )}
      />
      <div className="paginacion">
        <span aria-live="polite">Página {pagina + 1}</span>
        <button
          className="boton boton-icono"
          type="button"
          aria-label="Página anterior"
          disabled={!pagina || cargando}
          onClick={() => setPagina(pagina - 1)}
        >
          <ChevronLeft aria-hidden="true" size={18} />
        </button>
        <button
          className="boton boton-icono"
          type="button"
          aria-label="Página siguiente"
          disabled={!datos?.hayMas || cargando || !!error}
          onClick={() => setPagina(pagina + 1)}
        >
          <ChevronRight aria-hidden="true" size={18} />
        </button>
      </div>
    </section>
  )
}

/** Muestra las acciones permitidas según el perfil y el estado del ingreso. */
export function AccionesIngreso({
  ingreso,
  historial,
  perfil,
  abrir,
}: {
  ingreso: Ingreso
  historial: boolean
  perfil: Perfil
  abrir: (accion: Accion) => void
}) {
  const previo = ingreso.estado === 'PENDIENTE_TRIAGE' || ingreso.estado === 'EN_ESPERA'
  return (
    <>
      <button
        className="boton boton-texto"
        aria-label={`Ver detalle de ${ingreso.nombre}`}
        onClick={() => abrir({ tipo: 'detalle', ingreso })}
      >
        Ver detalle
      </button>
      {!historial && perfil === 'ADMISIONES' && ingreso.estado !== 'ANULADO' && (
        <>
          <button className="boton boton-texto" onClick={() => abrir({ tipo: 'editar', ingreso })}>
            Corregir
          </button>
          {previo && (
            <button className="boton boton-texto" onClick={() => abrir({ tipo: 'retirar', ingreso })}>
              Registrar retiro
            </button>
          )}
          {ingreso.estado === 'PENDIENTE_TRIAGE' && (
            <button className="boton boton-texto" onClick={() => abrir({ tipo: 'anular', ingreso })}>
              Anular
            </button>
          )}
        </>
      )}
      {!historial && perfil === 'TRIAGE' && previo && (
        <button className="boton boton-texto" onClick={() => abrir({ tipo: 'triage', ingreso })}>
          {ingreso.nivel ? 'Reclasificar' : 'Clasificar'}
        </button>
      )}
      {!historial && perfil === 'ATENCION' && ingreso.estado === 'EN_ATENCION' && (
        <button className="boton boton-texto" onClick={() => abrir({ tipo: 'egresar', ingreso })}>
          Registrar egreso
        </button>
      )}
    </>
  )
}

/** Abre el formulario adecuado y envía los datos al confirmar la acción. */
function ModalAccion({
  accion,
  cerrar,
  completar,
  refrescarCola,
  colaVigente,
}: {
  accion: Accion
  cerrar: () => void
  completar: (mensaje: string) => void
  refrescarCola: () => Promise<void>
  colaVigente: boolean
}) {
  const [modulos, setModulos] = useState<Modulo[] | null>(null)
  const [errorModulos, setErrorModulos] = useState('')
  const requiereModulo = accion.tipo === 'triage' || (accion.tipo === 'llamar' && !accion.turno.modulo)

  useEffect(() => {
    if (!requiereModulo) return
    const ctrl = new AbortController()
    api
      .modulos(ctrl.signal)
      .then(setModulos)
      .catch((error) => {
        if (!ctrl.signal.aborted) setErrorModulos(mensajeError(error))
      })
    return () => ctrl.abort()
  }, [requiereModulo])

  if (accion.tipo === 'detalle')
    return (
      <Dialogo titulo="Detalle del ingreso" cerrar={cerrar}>
        <Historial id={accion.ingreso.id} />
      </Dialogo>
    )

  const tipo = accion.tipo
  const titulos = {
    nuevo: 'Registrar ingreso',
    editar: 'Corregir datos',
    triage: 'Clasificación de triage',
    retirar: 'Registrar retiro',
    egresar: 'Registrar egreso',
    anular: 'Anular ingreso',
    llamar: 'Iniciar atención',
  }
  const mensajes = {
    nuevo: 'Ingreso registrado.',
    editar: 'Datos corregidos.',
    triage: 'Clasificación guardada.',
    retirar: 'Retiro registrado.',
    egresar: 'Egreso registrado.',
    anular: 'Ingreso anulado.',
    llamar: 'Atención iniciada.',
  }
  const ingreso = 'ingreso' in accion ? accion.ingreso : undefined
  const descripcion =
    accion.tipo === 'llamar'
      ? `${accion.turno.nombre} · ${accion.turno.turno} · ${accion.turno.modulo?.nombre ?? 'Por asignar'}`
      : ingreso
        ? `${ingreso.nombre} · ${ingreso.turno}`
        : undefined

  async function guardar(datos: FormData) {
    const personal = (): DatosPersonales => ({
      nombre: String(datos.get('nombre') ?? ''),
      documento: String(datos.get('documento') ?? ''),
      edad: Number(datos.get('edad')),
    })
    const numero = (campo: string) => Number(datos.get(campo))
    try {
      switch (accion.tipo) {
        case 'nuevo':
          await api.registrar(personal())
          break
        case 'editar':
          await api.corregir(accion.ingreso.id, { datos: personal(), version: accion.ingreso.version })
          break
        case 'triage':
          await api.clasificar(accion.ingreso.id, {
            nivel: numero('nivel'),
            moduloId: numero('moduloId'),
            fc: numero('fc'),
            fr: numero('fr'),
            sistolica: numero('sistolica'),
            diastolica: numero('diastolica'),
            temperatura: numero('temperatura'),
            saturacion: numero('saturacion'),
            version: accion.ingreso.version,
          })
          break
        case 'retirar':
        case 'egresar':
          await api.cambiarEstado(accion.ingreso.id, {
            estado: accion.tipo === 'retirar' ? 'RETIRADO' : 'EGRESADO',
            version: accion.ingreso.version,
          })
          break
        case 'anular':
          await api.anular(accion.ingreso.id, {
            motivo: String(datos.get('motivo') ?? ''),
            version: accion.ingreso.version,
          })
          break
        case 'llamar':
          if (!colaVigente)
            throw new SolicitudError(409, {}, 'Actualiza la cola antes de confirmar el llamado.')
          await api.llamar({
            ingresoId: accion.turno.id,
            version: accion.turno.version,
            moduloId: accion.turno.modulo ? undefined : numero('moduloId'),
          })
          break
      }
      completar(mensajes[tipo])
    } catch (error) {
      if (accion.tipo === 'llamar') await refrescarCola()
      throw error
    }
  }

  return (
    <Dialogo titulo={titulos[accion.tipo]} cerrar={cerrar}>
      {requiereModulo && !modulos ? (
        <p
          className={errorModulos ? 'aviso error margen-panel' : 'margen-panel'}
          role={errorModulos ? 'alert' : 'status'}
        >
          {errorModulos || 'Consultando los módulos…'}
        </p>
      ) : (
        <Formulario
          boton={accion.tipo === 'triage' ? 'Guardar clasificación' : titulos[accion.tipo]}
          cerrar={cerrar}
          guardar={guardar}
          peligro={accion.tipo === 'anular'}
          descripcion={descripcion}
        >
          {(errores) => (
            <>
              {(accion.tipo === 'nuevo' || accion.tipo === 'editar') && (
                <DatosIngreso ingreso={ingreso} errores={errores} />
              )}
              {accion.tipo === 'triage' && (
                <DatosTriage ingreso={accion.ingreso} modulos={modulos ?? []} errores={errores} />
              )}
              {accion.tipo === 'anular' && <Motivo error={errores.motivo} />}
              {accion.tipo === 'llamar' && !accion.turno.modulo && (
                <SelectorModulo modulos={modulos ?? []} error={errores.moduloId} />
              )}
            </>
          )}
        </Formulario>
      )}
    </Dialogo>
  )
}

/** Muestra los datos de la visita y los cambios anotados desde su llegada. */
function Historial({ id }: { id: number }) {
  const [datos, setDatos] = useState<Detalle | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    api
      .detalle(id, ctrl.signal)
      .then(setDatos)
      .catch((causa) => {
        if (!ctrl.signal.aborted) setError(mensajeError(causa))
      })
    return () => ctrl.abort()
  }, [id])
  if (error)
    return (
      <p className="aviso error margen-panel" role="alert">
        {error}
      </p>
    )
  if (!datos)
    return (
      <p className="margen-panel" role="status">
        Consultando el historial…
      </p>
    )
  const { ingreso, historial } = datos
  return (
    <div className="detalle">
      <h3>{ingreso.nombre}</h3>
      <dl className="resumen-detalle">
        <div>
          <dt>Documento</dt>
          <dd>{ingreso.documento}</dd>
        </div>
        <div>
          <dt>Edad</dt>
          <dd>{ingreso.edad} años</dd>
        </div>
        <div>
          <dt>Hora de llegada</dt>
          <dd>
            <time dateTime={ingreso.llegada}>
              {fecha(ingreso.llegada)} · {hora(ingreso.llegada)}
            </time>
          </dd>
        </div>
        <div>
          <dt>Turno</dt>
          <dd>{ingreso.turno}</dd>
        </div>
        <div>
          <dt>Triage</dt>
          <dd>
            <Nivel nivel={ingreso.nivel} />
          </dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>{estados[ingreso.estado]}</dd>
        </div>
        <div>
          <dt>Módulo</dt>
          <dd>{ingreso.modulo?.nombre ?? 'Por asignar'}</dd>
        </div>
      </dl>
      {ingreso.legadoIncompleto && (
        <p className="aviso advertencia">Registro histórico con signos incompletos.</p>
      )}
      {ingreso.observaciones && <p className="texto-secundario">{ingreso.observaciones}</p>}
      <h3>Historial de cambios</h3>
      <ol className="linea-tiempo">
        {historial.map((evento, posicion) => (
          <li key={posicion}>
            <strong>{etiquetasEvento[evento.tipo] ?? evento.tipo}</strong>
            <p>
              <time dateTime={evento.fecha}>
                {fecha(evento.fecha)} · {hora(evento.fecha)}
              </time>{' '}
              · {evento.operador}
              {evento.nivel && <> · Triage {niveles[evento.nivel - 1]}</>}
            </p>
            {evento.detalle && <p>{evento.detalle}</p>}
          </li>
        ))}
      </ol>
    </div>
  )
}
