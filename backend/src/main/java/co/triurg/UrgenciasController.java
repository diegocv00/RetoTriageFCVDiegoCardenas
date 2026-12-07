package co.triurg;

import static co.triurg.Urgencias.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.security.Principal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.server.ResponseStatusException;

/** Expone las operaciones que usa la interfaz de urgencias. */
@RestController
@RequestMapping("/api/v1")
class UrgenciasController {

    private final IngresoService servicio;

    UrgenciasController(IngresoService servicio) {
        this.servicio = servicio;
    }

    @GetMapping("/csrf")
    Map<String, String> csrf(CsrfToken token) {
        return Map.of("token", token.getToken(), "cabecera", token.getHeaderName());
    }

    @GetMapping("/sesion")
    Map<String, String> sesion(Authentication auth) {
        return Map.of(
            "usuario",
            auth.getName(),
            "perfil",
            auth.getAuthorities().iterator().next().getAuthority().substring("ROLE_".length())
        );
    }

    @GetMapping("/ingresos")
    Pagina listar(
        @RequestParam(defaultValue = "") @Size(max = 180) String q,
        @RequestParam(required = false) @Nullable Estado estado,
        @RequestParam(defaultValue = "0") @PositiveOrZero int pagina
    ) {
        return servicio.listar(q, estado, pagina);
    }

    @GetMapping("/ingresos/{id}")
    Detalle detalle(@PathVariable long id) {
        return servicio.detalle(id);
    }

    @PostMapping("/ingresos")
    ResponseEntity<Ingreso> registrar(@Valid @RequestBody DatosPersonales datos, Principal operador) {
        Ingreso ingreso = servicio.registrar(datos, operador.getName());
        return ResponseEntity.created(URI.create("/api/v1/ingresos/" + ingreso.id())).body(ingreso);
    }

    @PutMapping("/ingresos/{id}")
    Ingreso corregir(@PathVariable long id, @Valid @RequestBody Correccion cambio, Principal operador) {
        return servicio.corregir(id, cambio, operador.getName());
    }

    @PutMapping("/ingresos/{id}/triage")
    Ingreso clasificar(@PathVariable long id, @Valid @RequestBody Clasificacion datos, Principal operador) {
        return servicio.clasificar(id, datos, operador.getName());
    }

    @PutMapping("/ingresos/{id}/estado")
    Ingreso cambiarEstado(
        @PathVariable long id,
        @Valid @RequestBody CambioEstado cambio,
        Authentication operador
    ) {
        boolean admisiones = operador
            .getAuthorities()
            .stream()
            .anyMatch(r -> r.getAuthority().equals("ROLE_ADMISIONES"));
        return servicio.cambiarEstado(id, cambio, operador.getName(), admisiones);
    }

    @DeleteMapping("/ingresos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void anular(@PathVariable long id, @Valid @RequestBody Anulacion motivo, Principal operador) {
        servicio.anular(id, motivo, operador.getName());
    }

    @GetMapping("/cola")
    Cola cola() {
        return servicio.cola();
    }

    @GetMapping("/sala")
    SalaPublica salaPublica() {
        return servicio.salaPublica();
    }

    @PostMapping("/cola/llamados")
    Ingreso llamar(@Valid @RequestBody Llamado llamado, Principal operador) {
        return servicio.llamar(llamado, operador.getName());
    }

    @GetMapping("/modulos")
    List<Modulo> modulos() {
        return servicio.modulos();
    }
}

/** Sirve la pantalla de turnos cuando se abre su enlace directo. */
@Controller
class SalaPublicaController {

    @GetMapping({ "/sala", "/sala/" })
    String pantallaDeTurnos() {
        return "forward:/index.html";
    }
}

/** Comprueba que la aplicación puede consultar la base antes de recibir tráfico. */
@RestController
class SaludController {

    private final JdbcClient db;

    SaludController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping("/salud")
    Map<String, String> salud() {
        db.sql("SELECT COUNT(*) FROM bloqueo_cola").query(Integer.class).single();
        return Map.of("estado", "ok");
    }
}

/** Devuelve mensajes legibles cuando una operación o sus datos no son válidos. */
@RestControllerAdvice
class ErroresApi {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail camposInvalidos(MethodArgumentNotValidException error) {
        var campos = new LinkedHashMap<String, String>();
        error
            .getBindingResult()
            .getFieldErrors()
            .forEach(campo -> campos.putIfAbsent(campo.getField(), "Revisa el valor de este campo."));
        var problema = ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST,
            "Revisa los campos indicados."
        );
        problema.setProperty("campos", campos);
        return problema;
    }

    @ExceptionHandler({
        HandlerMethodValidationException.class,
        org.springframework.http.converter.HttpMessageNotReadableException.class,
        org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
    })
    ProblemDetail solicitudInvalida() {
        return ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST,
            "La solicitud contiene valores inválidos."
        );
    }

    @ExceptionHandler(ResponseStatusException.class)
    ProblemDetail estado(ResponseStatusException error) {
        return error.getBody();
    }
}
