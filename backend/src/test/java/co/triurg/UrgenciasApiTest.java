package co.triurg;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = { "spring.profiles.active=demo", "spring.datasource.url=jdbc:h2:mem:api;DB_CLOSE_DELAY=-1" }
)
class UrgenciasApiTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort
    int puerto;

    @Test
    void crudTriageColaTrazabilidadYPermisos() throws Exception {
        Cliente anonimo = new Cliente();
        assertThat(anonimo.get("/cola").statusCode()).isEqualTo(401);
        assertThat(anonimo.enviarSinCsrf("/sesion").statusCode()).isEqualTo(403);
        Cliente admisiones = iniciar("admisiones", "Demo-adm-2026", "ADMISIONES");
        Cliente triage = iniciar("triage", "Demo-tri-2026", "TRIAGE");
        Cliente medico = iniciar("atencion", "Demo-ate-2026", "ATENCION");
        Cliente segundoMedico = iniciar("atencion", "Demo-ate-2026", "ATENCION");
        assertThat(leer(admisiones.get("/modulos"), 200).size()).isEqualTo(3);

        assertThat(
            triage.enviar("POST", "/ingresos", paciente("Prohibido", "S-0"), true).statusCode()
        ).isEqualTo(403);
        JsonNode primero = leer(
            admisiones.enviar("POST", "/ingresos", paciente("Andrea Prueba", "S-1"), true),
            201
        );
        JsonNode segundo = leer(
            admisiones.enviar("POST", "/ingresos", paciente("Bruno Prueba", "S-1"), true),
            201
        );
        JsonNode urgente = leer(
            admisiones.enviar("POST", "/ingresos", paciente("Celia Prueba", "S-3"), true),
            201
        );
        JsonNode error = leer(
            admisiones.enviar("POST", "/ingresos", paciente("Registro erróneo", "S-4"), true),
            201
        );
        String rutaPrimero = ruta(primero);
        JsonNode corregido = leer(
            admisiones.enviar(
                "PUT",
                rutaPrimero,
                Map.of("datos", paciente("Andrea Prueba Corregida", "S-1"), "version", 0),
                true
            ),
            200
        );
        assertThat(corregido.path("nombre").asString()).isEqualTo("Andrea Prueba Corregida");
        assertThat(leer(admisiones.get("/ingresos?q=S-1"), 200).path("elementos").size()).isEqualTo(2);
        assertThat(
            admisiones
                .enviar("DELETE", ruta(error), Map.of("version", 0, "motivo", "Registro duplicado"), true)
                .statusCode()
        ).isEqualTo(204);
        assertThat(
            leer(admisiones.get(ruta(error)), 200)
                .path("historial")
                .get(1)
                .path("detalle")
                .asString()
        ).isEqualTo("Registro duplicado");

        Map<String, Object> clasificacion = signos(3, 1);
        for (String faltante : new String[] {
            "fc",
            "fr",
            "sistolica",
            "diastolica",
            "temperatura",
            "saturacion",
        }) {
            var incompleto = new HashMap<>(clasificacion);
            incompleto.remove(faltante);
            JsonNode fallo = leer(triage.enviar("PUT", rutaPrimero + "/triage", incompleto, true), 400);
            assertThat(fallo.path("campos").has(faltante)).isTrue();
        }
        assertThat(
            admisiones.enviar("PUT", rutaPrimero + "/triage", clasificacion, true).statusCode()
        ).isEqualTo(403);
        assertThat(
            triage.enviar("PUT", ruta(segundo) + "/triage", signos(3, 0), true).statusCode()
        ).isEqualTo(200);
        assertThat(triage.enviar("PUT", rutaPrimero + "/triage", clasificacion, true).statusCode()).isEqualTo(
            200
        );
        assertThat(
            triage.enviar("PUT", ruta(urgente) + "/triage", signos(1, 0), true).statusCode()
        ).isEqualTo(200);
        JsonNode cola = leer(medico.get("/cola"), 200);
        JsonNode espera = cola.path("elementos");
        assertThat(espera.get(0).path("id").asLong()).isEqualTo(urgente.path("id").asLong());
        assertThat(espera.get(0).path("tiempoCumplido").asBoolean()).isTrue();
        assertThat(espera.get(1).path("id").asLong()).isEqualTo(primero.path("id").asLong());
        assertThat(espera.get(1).path("limiteMinutos").asInt()).isEqualTo(60);
        assertThat(espera.get(2).path("id").asLong()).isEqualTo(segundo.path("id").asLong());

        var respuestaSala = anonimo.get("/sala");
        JsonNode salaEnEspera = leer(respuestaSala, 200);
        JsonNode turnoPublico = salaEnEspera.path("enEspera").get(0);
        assertThat(turnoPublico.size()).isEqualTo(2);
        assertThat(turnoPublico.path("turno").asString()).isEqualTo(urgente.path("turno").asString());
        assertThat(turnoPublico.path("modulo").asString()).isEqualTo("Módulo 1");
        assertThat(salaEnEspera.path("llamados").size()).isZero();
        assertThat(respuestaSala.body()).doesNotContain(
            "Celia Prueba",
            "S-3",
            "documento",
            "nivel",
            "signos"
        );

        assertThat(
            medico.enviar("POST", "/cola/llamados", llamado(espera.get(1)), true).statusCode()
        ).isEqualTo(409);
        assertThat(
            admisiones.enviar("POST", "/cola/llamados", llamado(espera.get(0)), true).statusCode()
        ).isEqualTo(403);
        var peticionUno = medico.peticion("POST", "/cola/llamados", llamado(espera.get(0)), true);
        var peticionDos = segundoMedico.peticion("POST", "/cola/llamados", llamado(espera.get(0)), true);
        var a = medico.http.sendAsync(peticionUno, HttpResponse.BodyHandlers.ofString());
        var b = segundoMedico.http.sendAsync(peticionDos, HttpResponse.BodyHandlers.ofString());
        CompletableFuture.allOf(a, b).join();
        assertThat(new int[] { a.join().statusCode(), b.join().statusCode() }).containsExactlyInAnyOrder(
            200,
            409
        );
        JsonNode salaTrasLlamar = leer(anonimo.get("/sala"), 200);
        assertThat(salaTrasLlamar.path("enEspera").size()).isEqualTo(2);
        assertThat(salaTrasLlamar.path("llamados").get(0)).isEqualTo(turnoPublico);
        assertThat(
            admisiones
                .enviar("PUT", ruta(urgente) + "/estado", Map.of("estado", "EGRESADO", "version", 2), true)
                .statusCode()
        ).isEqualTo(403);
        assertThat(
            medico
                .enviar("PUT", ruta(urgente) + "/estado", Map.of("estado", "EGRESADO", "version", 2), true)
                .statusCode()
        ).isEqualTo(200);
        assertThat(leer(anonimo.get("/sala"), 200).path("llamados").size()).isZero();
        assertThat(
            admisiones
                .enviar("PUT", ruta(segundo) + "/estado", Map.of("estado", "RETIRADO", "version", 1), true)
                .statusCode()
        ).isEqualTo(200);
        assertThat(
            leer(medico.get(ruta(urgente)), 200)
                .path("historial")
                .get(2)
                .path("operador")
                .asString()
        ).isEqualTo("atencion");
        assertThat(leer(medico.get("/cola"), 200).path("elementos").size()).isEqualTo(1);
    }

    @Test
    void tiemposInternosIncluyenLaCorreccionDeTriageTres() {
        assertThat(new int[] {
            IngresoService.limiteMinutos(1),
            IngresoService.limiteMinutos(2),
            IngresoService.limiteMinutos(3),
            IngresoService.limiteMinutos(4),
            IngresoService.limiteMinutos(5),
        }).containsExactly(0, 30, 60, 180, 240);
    }

    private Cliente iniciar(String usuario, String clave, String perfil) throws Exception {
        Cliente cliente = new Cliente();
        var login = cliente.peticion("POST", "/sesion", "username=" + usuario + "&password=" + clave, true);
        assertThat(cliente.http.send(login, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(
            204
        );
        assertThat(leer(cliente.get("/sesion"), 200).path("perfil").asString()).isEqualTo(perfil);
        return cliente;
    }

    private static Map<String, Object> paciente(String nombre, String documento) {
        return Map.of("nombre", nombre, "documento", documento, "edad", 30);
    }

    private static Map<String, Object> signos(int nivel, int version) {
        return Map.of(
            "nivel",
            nivel,
            "version",
            version,
            "moduloId",
            1,
            "fc",
            86,
            "fr",
            21,
            "sistolica",
            115,
            "diastolica",
            76,
            "temperatura",
            36.3,
            "saturacion",
            96
        );
    }

    private static String ruta(JsonNode ingreso) {
        return "/ingresos/" + ingreso.path("id").asLong();
    }

    private static Map<String, Long> llamado(JsonNode turno) {
        return Map.of("ingresoId", turno.path("id").asLong(), "version", turno.path("version").asLong());
    }

    private static JsonNode leer(HttpResponse<String> res, int estado) {
        assertThat(res.statusCode())
            .withFailMessage("HTTP %s: %s", res.statusCode(), res.body())
            .isEqualTo(estado);
        return JSON.readTree(res.body());
    }

    private final class Cliente {

        final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
            .build();

        HttpResponse<String> get(String ruta) throws Exception {
            return enviar("GET", ruta, null, false);
        }

        HttpResponse<String> enviarSinCsrf(String ruta) throws Exception {
            return enviar("POST", ruta, "username=admisiones", false);
        }

        HttpResponse<String> enviar(String metodo, String ruta, Object datos, boolean csrf) throws Exception {
            return http.send(peticion(metodo, ruta, datos, csrf), HttpResponse.BodyHandlers.ofString());
        }

        HttpRequest peticion(String metodo, String ruta, Object datos, boolean csrf) throws Exception {
            var builder = HttpRequest.newBuilder(
                URI.create("http://127.0.0.1:" + puerto + "/api/v1" + ruta)
            ).timeout(Duration.ofSeconds(20));
            if (csrf) {
                var token = leer(get("/csrf"), 200);
                builder.header(token.path("cabecera").asString(), token.path("token").asString());
            }
            if (datos == null) {
                return builder.method(metodo, HttpRequest.BodyPublishers.noBody()).build();
            }
            boolean form = datos instanceof String;
            return builder
                .header("Content-Type", form ? "application/x-www-form-urlencoded" : "application/json")
                .method(
                    metodo,
                    HttpRequest.BodyPublishers.ofString(
                        form ? (String) datos : JSON.writeValueAsString(datos)
                    )
                )
                .build();
        }
    }
}
