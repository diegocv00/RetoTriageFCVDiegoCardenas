package co.triurg;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

final class Urgencias {
    private Urgencias() {}

    enum Estado { PENDIENTE_TRIAGE, EN_ESPERA, EN_ATENCION, EGRESADO, RETIRADO, ANULADO }

    record DatosPersonales(@NotBlank @Size(max = 180) String nombre,
                           @NotBlank @Size(max = 40) String documento,
                           @NotNull @PositiveOrZero Integer edad) {}

    record Correccion(@NotNull @Valid DatosPersonales datos, @NotNull @PositiveOrZero Long version) {}

    record Clasificacion(@NotNull @Min(1) @Max(5) Integer nivel, @NotNull @Positive Integer moduloId,
                         @NotNull @Positive Integer fc, @NotNull @Positive Integer fr,
                         @NotNull @Positive Integer sistolica, @NotNull @Positive Integer diastolica,
                         @NotNull @Digits(integer = 3, fraction = 2) BigDecimal temperatura,
                         @NotNull @Min(0) @Max(100) Integer saturacion, @NotNull @PositiveOrZero Long version) {}

    record CambioEstado(@NotNull Estado estado, @NotNull @PositiveOrZero Long version) {}
    record Anulacion(@NotBlank @Size(max = 500) String motivo, @NotNull @PositiveOrZero Long version) {}
    record Llamado(@NotNull @Positive Long ingresoId, @NotNull @PositiveOrZero Long version,
                   @Positive Integer moduloId) {}

    record Modulo(int id, String nombre) {}
    record Signos(Integer fc, Integer fr, Integer sistolica, Integer diastolica,
                  BigDecimal temperatura, Integer saturacion) {
        boolean completos() {
            return fc != null && fr != null && sistolica != null && diastolica != null
                && temperatura != null && saturacion != null;
        }
    }

    record Ingreso(long id, String turno, String legadoId, String nombre, String documento, int edad,
                   Instant llegada, Estado estado, Integer nivel, Modulo modulo, Signos signos,
                   boolean legadoIncompleto, String observaciones, long version) {}

    record Evento(Instant fecha, String operador, String tipo, Estado estado, Integer nivel, String detalle) {}
    record Detalle(Ingreso ingreso, List<Evento> historial) {}
    record Pagina(List<Ingreso> elementos, int pagina, boolean hayMas) {}

    record Turno(long id, String turno, String nombre, Instant llegada, int nivel, Modulo modulo,
                 int limiteMinutos, long esperaMinutos, boolean tiempoCumplido, long version) {}
    record Cola(List<Turno> elementos, Turno siguiente, Instant actualizadoEn) {}

    record Legado(String legadoId, DatosPersonales datos, Instant llegada, Estado estado, int nivel,
                  Signos signos, String observaciones) {}
    record ResultadoImportacion(int importados, int existentes, int incompletos) {}
}
