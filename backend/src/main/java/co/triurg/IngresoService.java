package co.triurg;

import static co.triurg.Urgencias.*;
import static co.triurg.Urgencias.Estado.*;
import static org.springframework.http.HttpStatus.*;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class IngresoService {
    private final IngresosJdbc ingresos;
    private final Clock reloj;

    IngresoService(IngresosJdbc ingresos, Clock reloj) {
        this.ingresos = ingresos;
        this.reloj = reloj;
    }

    Pagina listar(String q, Estado estado, int pagina) {
        return ingresos.listar(q, estado, pagina);
    }

    Detalle detalle(long id) {
        return new Detalle(ingresos.buscar(id), ingresos.historial(id));
    }

    List<Modulo> modulos() {
        return ingresos.modulosActivos();
    }

    @Transactional
    public void configurarModulos(List<Modulo> modulos) {
        ingresos.bloquearCola();
        ingresos.desactivarModulos();
        modulos.forEach(ingresos::guardarModulo);
    }

    @Transactional
    public Ingreso registrar(DatosPersonales datos, String operador) {
        Instant ahora = reloj.instant();
        long id = ingresos.registrar(datos, ahora);
        return evento(id, ahora, operador, "INGRESO", null);
    }

    @Transactional
    public Ingreso corregir(long id, Correccion cambio, String operador) {
        if (ingresos.buscar(id).estado() == ANULADO) {
            throw conflicto("El ingreso está anulado.");
        }
        verificarActualizacion(ingresos.corregir(id, cambio));
        return evento(id, reloj.instant(), operador, "CORRECCION", "Se actualizaron los datos del ingreso.");
    }

    @Transactional
    public Ingreso clasificar(long id, Clasificacion datos, String operador) {
        ingresos.bloquearCola();
        Ingreso anterior = ingresos.buscar(id);
        if (anterior.estado() != PENDIENTE_TRIAGE && anterior.estado() != EN_ESPERA) {
            throw conflicto("Solo se pueden clasificar ingresos pendientes o en espera.");
        }
        validarModulo(datos.moduloId());
        verificarActualizacion(ingresos.clasificar(id, datos));
        return evento(id, reloj.instant(), operador, anterior.nivel() == null ? "TRIAGE" : "RECLASIFICACION",
            "Módulo asignado: " + datos.moduloId());
    }

    @Transactional
    public Ingreso cambiarEstado(long id, CambioEstado cambio, String operador, boolean esAdmisiones) {
        Estado destino = cambio.estado();
        if ((destino == RETIRADO && !esAdmisiones) || (destino == EGRESADO && esAdmisiones)) {
            throw new ResponseStatusException(FORBIDDEN, "Tu perfil no puede registrar ese cambio.");
        }
        ingresos.bloquearCola();
        Estado previo = ingresos.buscar(id).estado();
        boolean retiro = destino == RETIRADO && (previo == PENDIENTE_TRIAGE || previo == EN_ESPERA);
        boolean egreso = destino == EGRESADO && previo == EN_ATENCION;
        if (!retiro && !egreso) {
            throw conflicto("El estado actual no permite ese cambio.");
        }
        verificarActualizacion(ingresos.cambiarEstado(id, cambio.version(), destino, null));
        return evento(id, reloj.instant(), operador, destino.name(), null);
    }

    @Transactional
    public void anular(long id, Anulacion anulacion, String operador) {
        if (ingresos.buscar(id).estado() != PENDIENTE_TRIAGE) {
            throw conflicto("Solo se pueden anular ingresos pendientes de triage.");
        }
        verificarActualizacion(ingresos.cambiarEstado(id, anulacion.version(), ANULADO, null));
        evento(id, reloj.instant(), operador, "ANULACION", anulacion.motivo().strip());
    }

    Cola cola() {
        Instant ahora = reloj.instant();
        var elementos = ingresos.enEspera().stream().map(ingreso -> turno(ingreso, ahora)).toList();
        return new Cola(elementos, elementos.isEmpty() ? null : elementos.getFirst(), ahora);
    }

    @Transactional
    public Ingreso llamar(Llamado llamado, String operador) {
        ingresos.bloquearCola();
        Ingreso primero = ingresos.siguiente().orElseThrow(() -> conflicto("La cola está vacía."));
        if (primero.id() != llamado.ingresoId() || primero.version() != llamado.version()) {
            throw conflicto("El siguiente turno cambió. Revisa la cola antes de volver a llamar.");
        }
        Integer modulo = llamado.moduloId();
        if (primero.modulo() == null) {
            validarModulo(modulo);
        } else if (modulo != null && modulo != primero.modulo().id()) {
            throw conflicto("El turno ya tiene un módulo asignado.");
        }
        verificarActualizacion(ingresos.cambiarEstado(primero.id(), primero.version(), EN_ATENCION, modulo));
        return evento(primero.id(), reloj.instant(), operador, "LLAMADO", null);
    }

    @Transactional
    public ResultadoImportacion importar(List<Legado> filas) {
        ingresos.bloquearCola();
        int importados = 0;
        int existentes = 0;
        int incompletos = 0;
        for (Legado fila : filas) {
            if (ingresos.existeLegado(fila.legadoId())) {
                existentes++;
                continue;
            }
            long id = ingresos.insertarLegado(fila);
            boolean incompleto = !fila.signos().completos();
            evento(id, reloj.instant(), "importador", "IMPORTACION",
                incompleto ? "Registro histórico con signos incompletos." : "Registro histórico.");
            importados++;
            if (incompleto) {
                incompletos++;
            }
        }
        return new ResultadoImportacion(importados, existentes, incompletos);
    }

    static int limiteMinutos(int nivel) {
        return switch (nivel) {
            case 1 -> 0;
            case 2 -> 30;
            case 3 -> 60;
            case 4 -> 180;
            case 5 -> 240;
            default -> throw new IllegalArgumentException("Nivel de triage inválido.");
        };
    }

    private static Turno turno(Ingreso ingreso, Instant ahora) {
        int limite = limiteMinutos(ingreso.nivel());
        long espera = Math.max(0, Duration.between(ingreso.llegada(), ahora).toMinutes());
        return new Turno(ingreso.id(), ingreso.turno(), ingreso.nombre(), ingreso.llegada(), ingreso.nivel(),
            ingreso.modulo(), limite, espera, espera >= limite, ingreso.version());
    }

    private Ingreso evento(long id, Instant fecha, String operador, String tipo, String detalle) {
        Ingreso ingreso = ingresos.buscar(id);
        ingresos.registrarEvento(ingreso, fecha, operador, tipo, detalle);
        return ingreso;
    }

    private void validarModulo(Integer id) {
        if (id == null || !ingresos.moduloActivo(id)) {
            throw new ResponseStatusException(BAD_REQUEST, "Selecciona un módulo activo.");
        }
    }

    private static void verificarActualizacion(int filas) {
        if (filas != 1) {
            throw conflicto("El ingreso cambió. Actualiza los datos e inténtalo de nuevo.");
        }
    }

    private static ResponseStatusException conflicto(String mensaje) {
        return new ResponseStatusException(CONFLICT, mensaje);
    }
}
