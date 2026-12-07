package co.triurg;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Objects;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

class PersistenciaH2Test {

    @TempDir
    Path temporal;

    @Test
    void migraImportaYReabreElArchivoSinDuplicar() throws Exception {
        Path archivo = temporal.resolve("sintetico.csv");
        Files.writeString(
            archivo,
            """
            id_ingreso;fecha;hora_llegada;documento;paciente;edad;fc;fr;ta;temp;sat;nivel;estado;observaciones
            S-01;02/03/2026;7:05 a. m.;S-110;Laura Sintética;25 años;84;19;100-70;36,4;98%;3;EN ESPERA;
            S-02;2026-03-02;1305;S-110;Laura Sintética;25;82;18;;36.3;95;tres;EGRESADO;Dato de prueba
            S-03;03-mar-2026;08:12;S-120;Mario Sintético;42;85;20;120/80;37;97;cuatro;En espera;
            """
        );
        long id;
        try (var app = iniciar()) {
            var servicio = app.getBean(IngresoService.class);
            var csv = app.getBean(CsvLegado.class);
            var filas = csv.leer(archivo);
            assertThat(filas).hasSize(3);
            assertThat(servicio.importar(filas)).isEqualTo(new Urgencias.ResultadoImportacion(3, 0, 1));
            var siguiente = Objects.requireNonNull(servicio.cola().siguiente());
            assertThat(siguiente.llegada()).isEqualTo(Instant.parse("2026-03-02T12:05:00Z"));
            assertThat(siguiente.modulo()).isNull();
            id = siguiente.id();
            assertThatThrownBy(() ->
                servicio.llamar(new Urgencias.Llamado(id, 0L, null), "prueba")
            ).hasMessageContaining("módulo activo");
            assertThat(servicio.detalle(id).historial()).hasSize(1);
        }
        try (var app = iniciar()) {
            var servicio = app.getBean(IngresoService.class);
            var csv = app.getBean(CsvLegado.class);
            app.getBean(Flyway.class).validate();
            assertThat(servicio.importar(csv.leer(archivo))).isEqualTo(
                new Urgencias.ResultadoImportacion(0, 3, 0)
            );
            var estadosDeLegado = servicio
                .listar("S-110", null, 0)
                .elementos()
                .stream()
                .map(ingreso -> ingreso.legadoIncompleto())
                .toList();
            assertThat(estadosDeLegado).containsExactlyInAnyOrder(false, true);
            assertThat(servicio.detalle(id).historial())
                .extracting(Urgencias.Evento::tipo)
                .containsExactly("IMPORTACION");
            var llamado = servicio.llamar(new Urgencias.Llamado(id, 0L, 2), "prueba");
            assertThat(llamado.estado()).isEqualTo(Urgencias.Estado.EN_ATENCION);
            assertThat(Objects.requireNonNull(llamado.modulo()).id()).isEqualTo(2);
        }
    }

    private ConfigurableApplicationContext iniciar() {
        String base = temporal.resolve("triurg").toAbsolutePath().toString().replace('\\', '/');
        return new SpringApplicationBuilder(TriurgApplication.class)
            .web(WebApplicationType.NONE)
            .run("--spring.datasource.url=jdbc:h2:file:" + base, "--spring.main.banner-mode=off");
    }
}
