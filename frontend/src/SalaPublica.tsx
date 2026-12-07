import { ArrowUpRight, BellRing, Clock3, HeartPulse, MapPin, Wifi, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from './api'
import { hora } from './modelo'
import type { SalaParaPacientes, TurnoPublico } from './modelo'
import './sala-publica.css'

/** Muestra la espera compartida y los módulos a los que se llamó a cada turno. */
export default function SalaPublica() {
  const [sala, guardarSala] = useState<SalaParaPacientes | null>(null)
  const [conexion, setConexion] = useState<'cargando' | 'activa' | 'interrumpida'>('cargando')

  useEffect(() => {
    document.title = 'Turnos de urgencias · TRIURG'
    let pendiente: AbortController | undefined

    async function actualizar() {
      if (pendiente || document.hidden) return
      const control = new AbortController()
      pendiente = control

      try {
        const resultado = await api.salaPublica(control.signal)
        if (!control.signal.aborted) {
          guardarSala(resultado)
          setConexion('activa')
        }
      } catch {
        if (!control.signal.aborted) setConexion('interrumpida')
      } finally {
        if (pendiente === control) pendiente = undefined
      }
    }

    function sinConexion() {
      pendiente?.abort()
      pendiente = undefined
      setConexion('interrumpida')
    }

    void actualizar()
    const intervalo = window.setInterval(actualizar, 5000)
    window.addEventListener('online', actualizar)
    window.addEventListener('offline', sinConexion)
    document.addEventListener('visibilitychange', actualizar)
    return () => {
      pendiente?.abort()
      window.clearInterval(intervalo)
      window.removeEventListener('online', actualizar)
      window.removeEventListener('offline', sinConexion)
      document.removeEventListener('visibilitychange', actualizar)
    }
  }, [])

  const ultimoLlamado = sala?.llamados[0]
  const otrosLlamados = sala?.llamados.slice(1) ?? []
  const proximo = sala?.enEspera[0]
  const mensajeDeTurno = [
    ultimoLlamado && `Turno llamado ${ultimoLlamado.turno}, ${ultimoLlamado.modulo ?? 'módulo por asignar'}.`,
    proximo && `Próximo turno en espera ${proximo.turno}.`,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="sala-publica">
      <header className="publica-encabezado">
        <div className="publica-contenedor publica-barra">
          <span className="publica-marca">
            <HeartPulse aria-hidden="true" />
            <span>
              <strong>TRIURG</strong>
              <small>Sala de urgencias</small>
            </span>
          </span>
          <a href="/">
            <span>Acceso del personal</span> <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </header>

      <main className="publica-contenedor publica-main">
        <div className="publica-titulo">
          <div>
            <h1>Turnos de urgencias</h1>
            <p>Cuando llamen tu turno, dirígete al módulo indicado.</p>
          </div>
          <p className={`publica-conexion publica-${conexion}`} role="status">
            {conexion === 'interrumpida' ? (
              <WifiOff size={17} aria-hidden="true" />
            ) : (
              <Wifi size={17} aria-hidden="true" />
            )}
            {conexion === 'activa'
              ? 'Actualización en vivo'
              : conexion === 'interrumpida'
                ? 'Sin conexión'
                : 'Conectando'}
          </p>
        </div>
        <div className="solo-lectores" role="status">
          {conexion === 'activa' ? mensajeDeTurno : ''}
        </div>
        {conexion === 'interrumpida' && (
          <p className="aviso advertencia">
            Los turnos pueden haber cambiado. La pantalla se actualizará al recuperar la conexión.
          </p>
        )}

        <div className="publica-destacados">
          <section className="publica-llamado" aria-labelledby="ultimo-llamado">
            <div className="publica-etiqueta">
              <BellRing size={22} aria-hidden="true" />
              <h2 id="ultimo-llamado">Último llamado</h2>
            </div>
            {ultimoLlamado ? (
              <TurnoDestacado turno={ultimoLlamado} />
            ) : (
              <p>
                {sala
                  ? 'Sin llamados activos'
                  : conexion === 'cargando'
                    ? 'Consultando los llamados…'
                    : 'Llamados no disponibles'}
              </p>
            )}
          </section>
          <section className="publica-proximo" aria-labelledby="proximo-turno">
            <div className="publica-etiqueta">
              <Clock3 size={22} aria-hidden="true" />
              <h2 id="proximo-turno">Próximo en espera</h2>
            </div>
            {proximo ? (
              <TurnoDestacado turno={proximo} />
            ) : (
              <p>
                {sala
                  ? 'Sin turnos en espera'
                  : conexion === 'cargando'
                    ? 'Consultando la cola…'
                    : 'Cola no disponible'}
              </p>
            )}
          </section>
        </div>

        {!!otrosLlamados.length && (
          <section className="publica-panel" aria-labelledby="otros-llamados">
            <h2 id="otros-llamados">Otros llamados</h2>
            <ListaDeTurnos turnos={otrosLlamados} etiqueta="Otros llamados activos" />
          </section>
        )}

        <section className="publica-panel" aria-labelledby="turnos-espera">
          <div className="publica-panel-cabecera">
            <div>
              <h2 id="turnos-espera">Turnos en espera</h2>
              <p>El orden puede cambiar según la prioridad de atención.</p>
            </div>
            {sala && (
              <span>
                {sala.enEspera.length} {sala.enEspera.length === 1 ? 'turno' : 'turnos'}
              </span>
            )}
          </div>
          {sala?.enEspera.length ? (
            <ListaDeTurnos turnos={sala.enEspera} etiqueta="Cola vigente" />
          ) : (
            <p className="publica-vacio">
              {sala ? 'La sala de espera está vacía.' : 'La lista todavía no está disponible.'}
            </p>
          )}
        </section>

        {sala && (
          <p className="publica-pie">
            Última actualización <time dateTime={sala.actualizadoEn}>{hora(sala.actualizadoEn)}</time> · Hora
            de Bogotá
          </p>
        )}
      </main>
    </div>
  )
}

function TurnoDestacado({ turno }: { turno: TurnoPublico }) {
  return (
    <div className="publica-turno">
      <strong>{turno.turno}</strong>
      <span>
        <MapPin size={20} aria-hidden="true" /> {turno.modulo ?? 'Módulo por asignar'}
      </span>
    </div>
  )
}

function ListaDeTurnos({ turnos, etiqueta }: { turnos: TurnoPublico[]; etiqueta: string }) {
  return (
    <ol className="publica-lista" aria-label={etiqueta}>
      {turnos.map((turno) => (
        <li key={turno.turno}>
          <strong>{turno.turno}</strong>
          <span>
            <MapPin size={17} aria-hidden="true" /> {turno.modulo ?? 'Módulo por asignar'}
          </span>
        </li>
      ))}
    </ol>
  )
}
