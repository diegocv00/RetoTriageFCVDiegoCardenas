package co.triurg;

import static co.triurg.Urgencias.Modulo;
import static org.springframework.http.HttpMethod.*;

import jakarta.servlet.http.HttpServletResponse;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;

/** Configura los permisos, las cuentas y el catálogo de módulos. */
@Configuration
class Configuracion {

    private static final Set<String> PERFILES = Set.of("ADMISIONES", "TRIAGE", "ATENCION");

    /** Comprueba el perfil antes de permitir un cambio en la API. */
    @Bean
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    SecurityFilterChain seguridad(HttpSecurity http) throws Exception {
        http.authorizeHttpRequests(reglas ->
            reglas
                .requestMatchers(
                    GET,
                    "/",
                    "/sala",
                    "/sala/",
                    "/index.html",
                    "/assets/**",
                    "/salud",
                    "/api/v1/csrf",
                    "/api/v1/sala"
                )
                .permitAll()
                .requestMatchers(POST, "/api/v1/sesion")
                .permitAll()
                .requestMatchers(POST, "/api/v1/ingresos")
                .hasRole("ADMISIONES")
                .requestMatchers(PUT, "/api/v1/ingresos/*/triage")
                .hasRole("TRIAGE")
                .requestMatchers(PUT, "/api/v1/ingresos/*/estado")
                .hasAnyRole("ADMISIONES", "ATENCION")
                .requestMatchers(PUT, "/api/v1/ingresos/*")
                .hasRole("ADMISIONES")
                .requestMatchers(DELETE, "/api/v1/ingresos/*")
                .hasRole("ADMISIONES")
                .requestMatchers(POST, "/api/v1/cola/llamados")
                .hasRole("ATENCION")
                .requestMatchers(GET, "/api/v1/**")
                .authenticated()
                .anyRequest()
                .denyAll()
        );
        http.formLogin(login ->
            login
                .loginPage("/")
                .loginProcessingUrl("/api/v1/sesion")
                .successHandler((req, res, auth) -> res.setStatus(HttpServletResponse.SC_NO_CONTENT))
                .failureHandler((req, res, error) -> res.setStatus(HttpServletResponse.SC_UNAUTHORIZED))
        );
        http.logout(logout ->
            logout
                .logoutUrl("/api/v1/sesion/salir")
                .logoutSuccessHandler((req, res, auth) -> res.setStatus(HttpServletResponse.SC_NO_CONTENT))
        );
        http.exceptionHandling(config ->
            config
                .authenticationEntryPoint((req, res, error) ->
                    res.setStatus(HttpServletResponse.SC_UNAUTHORIZED)
                )
                .accessDeniedHandler((req, res, error) -> res.setStatus(HttpServletResponse.SC_FORBIDDEN))
        );
        http.requestCache(cache -> cache.disable());
        return http.build();
    }

    @Bean
    InMemoryUserDetailsManager usuarios(@Value("${triurg.usuarios}") String definiciones) {
        var usuarios = new InMemoryUserDetailsManager();
        var encoder = PasswordEncoderFactories.createDelegatingPasswordEncoder();
        for (String entrada : definiciones.split(";")) {
            if (entrada.isBlank()) {
                continue;
            }
            String[] partes = entrada.split(":", 3);
            if (
                partes.length != 3 ||
                partes[0].isBlank() ||
                partes[0].length() > 100 ||
                !PERFILES.contains(partes[1]) ||
                partes[2].isBlank()
            ) {
                throw new IllegalArgumentException("Revisa TRIURG_USUARIOS: usuario:PERFIL:clave.");
            }
            usuarios.createUser(
                User.withUsername(partes[0].strip())
                    .roles(partes[1])
                    .password(encoder.encode(partes[2]))
                    .build()
            );
        }
        return usuarios;
    }

    @Bean
    ApplicationRunner catalogo(IngresoService servicio, @Value("${triurg.modulos}") String definiciones) {
        return args -> {
            var modulos = new ArrayList<Modulo>();
            var ids = new HashSet<Integer>();
            for (String entrada : definiciones.split(",")) {
                String[] partes = entrada.strip().split(":", 2);
                if (
                    partes.length != 2 ||
                    partes[1].isBlank() ||
                    partes[1].length() > 100 ||
                    !partes[0].matches("[1-9][0-9]*")
                ) {
                    throw new IllegalArgumentException("Revisa TRIURG_MODULOS: id:nombre,id:nombre.");
                }
                int id = Integer.parseInt(partes[0]);
                if (!ids.add(id)) {
                    throw new IllegalArgumentException("TRIURG_MODULOS tiene identificadores repetidos.");
                }
                modulos.add(new Modulo(id, partes[1].strip()));
            }
            servicio.configurarModulos(modulos);
        };
    }
}
