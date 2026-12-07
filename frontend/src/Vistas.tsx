import {
  Activity,
  ArrowRight,
  CircleAlert,
  Clock3,
  History,
  ListOrdered,
  MapPin,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { duracion, estados, estadosIngreso, fecha, hora, niveles } from './modelo'
import type { Cola, Estado, Ingreso, Perfil, Turno } from './modelo'

export function Nivel({ nivel }: { nivel: number | null }) {
  if (!nivel) return <span className="texto-secundario">Sin clasificar</span>
  return <span className={`nivel nivel-${nivel}`}>Triage {niveles[nivel - 1]}</span>
}

export function NombrePaciente({ nombre }: { nombre: string }) {
  const iniciales = nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
  return (
    <span className="paciente">
      <span className="iniciales" aria-hidden="true">
        {iniciales}
      </span>
      <strong>{nombre}</strong>
    </span>
  )
}

function Resumen({
  icono,
  titulo,
  valor,
  color,
}: {
  icono: ReactNode
  titulo: string
  valor: number | string
  color: string
}) {
  return (
    <div className="indicador">
      <span className={`icono-indicador ${color}`}>{icono}</span>
      <div>
        <span className="texto-secundario">{titulo}</span>
        <strong>{valor}</strong>
      </div>
    </div>
  )
}

type SalaProps = {
  cola: Cola | null
  conexion: 'cargando' | 'activa' | 'interrumpida'
  perfil: Perfil
  refrescar: () => void
  llamar: (turno: Turno) => void
}

/** Presenta el siguiente turno y la lista priorizada, con aviso si se pierde la conexión. */
export function Sala({ cola, conexion, perfil, refrescar, llamar }: SalaProps) {
  const siguiente = cola?.siguiente
  const lista = cola?.elementos ?? []
  const inmediata = lista.filter((p) => p.nivel === 1).length
  const vencidos = lista.filter((p) => p.nivel !== 1 && p.tiempoCumplido).length
  return (
    <>
      <div className="solo-lectores" role="status">
        {conexion === 'activa' &&
          (siguiente
            ? `Siguiente turno: ${siguiente.turno}, ${siguiente.nombre}${siguiente.nivel === 1 ? ', atención inmediata' : ''}.`
            : 'La cola de espera está vacía.')}
      </div>
      {conexion === 'interrumpida' && (
        <div className="aviso advertencia" role="alert">
          <CircleAlert aria-hidden="true" size={19} />
          <span>La conexión se interrumpió. Actualiza la lista para poder llamar al siguiente turno.</span>
          <button className="boton boton-texto" onClick={refrescar}>
            Reintentar
          </button>
        </div>
      )}
      <div className="indicadores" aria-label="Resumen de espera">
        <Resumen icono={<UsersRound />} titulo="En espera" valor={cola ? lista.length : '—'} color="azul" />
        <Resumen
          icono={<Activity />}
          titulo="Atención inmediata"
          valor={cola ? inmediata : '—'}
          color="rojo"
        />
        <Resumen
          icono={<Clock3 />}
          titulo="Tiempo límite cumplido"
          valor={cola ? vencidos : '—'}
          color="ambar"
        />
      </div>

      <section
        className={`siguiente ${siguiente?.nivel === 1 ? 'siguiente-urgente' : ''}`}
        aria-labelledby="titulo-siguiente"
      >
        <div className="icono-siguiente">
          <Activity aria-hidden="true" />
        </div>
        <div className="siguiente-contenido">
          <h2 id="titulo-siguiente">Siguiente en cola</h2>
          {siguiente ? (
            <>
              <strong className="nombre-siguiente">{siguiente.nombre}</strong>
              <div className="siguiente-datos">
                <strong className="codigo">{siguiente.turno}</strong>
                <Nivel nivel={siguiente.nivel} />
                <span>
                  <MapPin size={16} aria-hidden="true" /> {siguiente.modulo?.nombre ?? 'Por asignar'}
                </span>
              </div>
              {siguiente.nivel === 1 && (
                <p className="urgente">
                  <CircleAlert size={16} aria-hidden="true" /> Atención inmediata
                </p>
              )}
            </>
          ) : (
            <p>
              {conexion === 'cargando'
                ? 'Cargando la cola…'
                : cola
                  ? 'No hay pacientes en espera.'
                  : 'Cola sin conexión.'}
            </p>
          )}
        </div>
        {perfil === 'ATENCION' && siguiente && (
          <button
            className="boton boton-principal"
            disabled={conexion !== 'activa'}
            onClick={() => llamar(siguiente)}
          >
            Llamar siguiente <ArrowRight size={17} aria-hidden="true" />
          </button>
        )}
      </section>

      <section className="panel" aria-labelledby="titulo-cola">
        <div className="panel-cabecera">
          <div>
            <h2 id="titulo-cola">Cola de espera</h2>
            <p className="texto-secundario">Por prioridad de triage y hora de llegada</p>
          </div>
          <button className="boton boton-secundario" onClick={refrescar}>
            <RefreshCw size={16} aria-hidden="true" /> Actualizar
          </button>
        </div>
        {!lista.length ? (
          <div className="vacio">
            <span className="icono-indicador azul">
              <ListOrdered aria-hidden="true" />
            </span>
            <strong>{conexion === 'cargando' ? 'Cargando pacientes…' : 'La cola está vacía'}</strong>
            {cola && <p>Los pacientes aparecen aquí al completar su clasificación.</p>}
          </div>
        ) : (
          <>
            <div
              className="tabla-scroll tabla-cola"
              tabIndex={0}
              role="region"
              aria-labelledby="leyenda-turnos"
            >
              <table>
                <caption id="leyenda-turnos" className="solo-lectores">
                  Turnos activos por prioridad
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Paciente</th>
                    <th scope="col">Turno</th>
                    <th scope="col">Triage</th>
                    <th scope="col">Módulo</th>
                    <th scope="col">Llegada</th>
                    <th scope="col">Espera</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((paciente) => (
                    <tr key={paciente.id}>
                      <th scope="row">
                        <NombrePaciente nombre={paciente.nombre} />
                      </th>
                      <td>
                        <strong className="codigo">{paciente.turno}</strong>
                      </td>
                      <td>
                        <Nivel nivel={paciente.nivel} />
                      </td>
                      <td>{paciente.modulo?.nombre ?? 'Por asignar'}</td>
                      <td>
                        <time dateTime={paciente.llegada}>{hora(paciente.llegada)}</time>
                      </td>
                      <td>
                        <EsperaTurno turno={paciente} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ol className="turnos-movil" role="list" aria-label="Turnos activos por prioridad">
              {lista.map((paciente) => (
                <li key={paciente.id}>
                  <NombrePaciente nombre={paciente.nombre} />
                  <dl>
                    <div>
                      <dt>Turno</dt>
                      <dd>
                        <strong className="codigo">{paciente.turno}</strong>
                      </dd>
                    </div>
                    <div>
                      <dt>Módulo</dt>
                      <dd>{paciente.modulo?.nombre ?? 'Por asignar'}</dd>
                    </div>
                    <div>
                      <dt>Clasificación</dt>
                      <dd>
                        <Nivel nivel={paciente.nivel} />
                      </dd>
                    </div>
                    <div>
                      <dt>Llegada</dt>
                      <dd>
                        <time dateTime={paciente.llegada}>{hora(paciente.llegada)}</time>
                      </dd>
                    </div>
                    <div>
                      <dt>Espera</dt>
                      <dd>
                        <EsperaTurno turno={paciente} />
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ol>
          </>
        )}
        <p className="pie-tabla texto-secundario">
          {cola && (
            <>
              Última actualización <time dateTime={cola.actualizadoEn}>{hora(cola.actualizadoEn)}</time> ·
              Hora de Bogotá
            </>
          )}
          {conexion === 'cargando' && !cola && 'Consultando el servicio'}
        </p>
      </section>
    </>
  )
}

function EsperaTurno({ turno }: { turno: Turno }) {
  return (
    <>
      <strong>{duracion(turno.esperaMinutos)}</strong>
      <span className={`detalle-espera ${turno.tiempoCumplido ? 'urgente' : 'texto-secundario'}`}>
        {turno.nivel === 1
          ? 'Atención inmediata'
          : turno.tiempoCumplido
            ? 'Límite cumplido'
            : `Límite: ${turno.limiteMinutos} min`}
      </span>
    </>
  )
}

/** Presenta los ingresos encontrados y las acciones disponibles para cada paciente. */
export function ListaIngresos({
  elementos,
  cargando,
  acciones,
}: {
  elementos: Ingreso[]
  cargando: boolean
  acciones: (ingreso: Ingreso) => ReactNode
}) {
  if (!elementos.length) {
    return (
      <div className="vacio">
        <span className="icono-indicador azul">
          <History aria-hidden="true" />
        </span>
        <strong>{cargando ? 'Cargando ingresos…' : 'No hay ingresos para mostrar'}</strong>
      </div>
    )
  }
  return (
    <div className="tabla-scroll" tabIndex={0} role="region" aria-label="Resultados de ingresos">
      <table>
        <caption className="solo-lectores">Ingresos y su estado actual</caption>
        <thead>
          <tr>
            <th scope="col">Paciente</th>
            <th scope="col">Documento · Edad</th>
            <th scope="col">Llegada</th>
            <th scope="col">Triage</th>
            <th scope="col">Estado</th>
            <th scope="col">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {elementos.map((ingreso) => (
            <tr key={ingreso.id}>
              <th scope="row">
                <NombrePaciente nombre={ingreso.nombre} />
              </th>
              <td>
                {ingreso.documento}
                <span className="detalle-espera texto-secundario">{ingreso.edad} años</span>
              </td>
              <td>
                <time dateTime={ingreso.llegada}>
                  {fecha(ingreso.llegada)}
                  <span className="detalle-espera texto-secundario">{hora(ingreso.llegada)}</span>
                </time>
              </td>
              <td>
                <Nivel nivel={ingreso.nivel} />
              </td>
              <td>
                <span className={`estado estado-${ingreso.estado.toLowerCase()}`}>
                  {estados[ingreso.estado]}
                </span>
              </td>
              <td>
                <div className="acciones-fila">{acciones(ingreso)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export const filtros: { valor: Estado | ''; texto: string }[] = [
  { valor: '', texto: 'Todos los estados' },
  ...estadosIngreso.map((valor) => ({ valor, texto: estados[valor] })),
]
