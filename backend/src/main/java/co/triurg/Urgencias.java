package co.triurg;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;

/** Define los datos que se comparten entre la API, las reglas de urgencias y la base. */
@NullMarked
final class Urgencias {

    private Urgencias() {}

    enum Estado {
        PENDIENTE_TRIAGE,
        EN_ESPERA,
        EN_ATENCION,
        EGRESADO,
        RETIRADO,
        ANULADO,
    }

    record DatosPersonales(
        @NotBlank @Size(max = 180) String nombre,
        @NotBlank @Size(max = 40) String documento,
        @NotNull @PositiveOrZero Integer edad
    ) {}

    record Correccion(@NotNull @Valid DatosPersonales datos, @NotNull @PositiveOrZero Long version) {}

    record Clasificacion(
        @NotNull @Min(1) @Max(5) Integer nivel,
        @NotNull @Positive Integer moduloId,
        @NotNull @Positive Integer fc,
        @NotNull @Positive Integer fr,
        @NotNull @Positive Integer sistolica,
        @NotNull @Positive Integer diastolica,
        @NotNull @Digits(integer = 3, fraction = 2) BigDecimal temperatura,
        @NotNull @Min(0) @Max(100) Integer saturacion,
        @NotNull @PositiveOrZero Long version
    ) {}

    record CambioEstado(@NotNull Estado estado, @NotNull @PositiveOrZero Long version) {}

    record Anulacion(@NotBlank @Size(max = 500) String motivo, @NotNull @PositiveOrZero Long version) {}

    record Llamado(
        @NotNull @Positive Long ingresoId,
        @NotNull @PositiveOrZero Long version,
        @Positive @Nullable Integer moduloId
    ) {}

    record Modulo(int id, String nombre) {}

    /** Los signos pueden estar vacíos antes del triage o al importar un registro histórico. */
    record Signos(
        @Nullable Integer fc,
        @Nullable Integer fr,
        @Nullable Integer sistolica,
        @Nullable Integer diastolica,
        @Nullable BigDecimal temperatura,
        @Nullable Integer saturacion
    ) {
        boolean completos() {
            return (
                fc != null &&
                fr != null &&
                sistolica != null &&
                diastolica != null &&
                temperatura != null &&
                saturacion != null
            );
        }
    }

    /** Datos de una visita a urgencias y su estado actual. */
    record Ingreso(
        long id,
        String turno,
        @Nullable String legadoId,
        String nombre,
        String documento,
        int edad,
        Instant llegada,
        Estado estado,
        @Nullable Integer nivel,
        @Nullable Modulo modulo,
        Signos signos,
        boolean legadoIncompleto,
        @Nullable String observaciones,
        long version
    ) {}

    /** Guarda quién hizo un cambio y cuándo. El nivel y el detalle se incluyen si corresponden. */
    record Evento(
        Instant fecha,
        String operador,
        String tipo,
        Estado estado,
        @Nullable Integer nivel,
        @Nullable String detalle
    ) {}

    record Detalle(Ingreso ingreso, List<Evento> historial) {}

    record Pagina(List<Ingreso> elementos, int pagina, boolean hayMas) {}

    /** Información de un paciente en espera, con el tiempo transcurrido y su límite. */
    record Turno(
        long id,
        String turno,
        String nombre,
        Instant llegada,
        int nivel,
        @Nullable Modulo modulo,
        int limiteMinutos,
        long esperaMinutos,
        boolean tiempoCumplido,
        long version
    ) {}

    record Cola(List<Turno> elementos, @Nullable Turno siguiente, Instant actualizadoEn) {}

    /** Identifica un turno en la pantalla compartida mediante su código y su módulo. */
    record TurnoPublico(String turno, @Nullable String modulo) {}

    /** Contiene la espera actual y los llamados que siguen en atención. */
    record SalaPublica(List<TurnoPublico> enEspera, List<TurnoPublico> llamados, Instant actualizadoEn) {}

    record Legado(
        String legadoId,
        DatosPersonales datos,
        Instant llegada,
        Estado estado,
        int nivel,
        Signos signos,
        @Nullable String observaciones
    ) {}

    record ResultadoImportacion(int importados, int existentes, int incompletos) {}
}
