package co.triurg;

import java.time.Clock;
import java.util.Arrays;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/** Inicia el servidor o importa el archivo histórico y cierra al terminar. */
@SpringBootApplication
public class TriurgApplication {

    public static void main(String[] args) {
        var app = new SpringApplication(TriurgApplication.class);
        boolean importacion = Arrays.stream(args).anyMatch(arg -> arg.startsWith("--triurg.importar="));
        if (importacion) {
            app.setWebApplicationType(WebApplicationType.NONE);
        }
        var contexto = app.run(args);
        if (importacion) {
            contexto.close();
        }
    }

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
