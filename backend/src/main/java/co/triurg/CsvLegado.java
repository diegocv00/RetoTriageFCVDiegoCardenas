package co.triurg;

import static co.triurg.Urgencias.*;

import java.io.IOException;
import java.io.PushbackReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.*;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.stereotype.Component;

@Component
class CsvLegado {
    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    private static final DateTimeFormatter DIA_MES_ANO = DateTimeFormatter.ofPattern("dd/MM/uuuu")
        .withResolverStyle(ResolverStyle.STRICT);
    private static final DateTimeFormatter HORA_12 = DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH);
    private static final List<String> MESES = List.of("ene", "feb", "mar", "abr", "may", "jun",
        "jul", "ago", "sep", "oct", "nov", "dic");
    private static final List<String> COLUMNAS = List.of("id_ingreso", "fecha", "hora_llegada", "documento",
        "paciente", "edad", "fc", "fr", "ta", "temp", "sat", "nivel", "estado", "observaciones");
    private static final CSVFormat FORMATO = CSVFormat.DEFAULT.builder().setDelimiter(';')
        .setHeader().setSkipHeaderRecord(true).setTrim(true).get();

    @Bean
    @ConditionalOnProperty("triurg.importar")
    ApplicationRunner importarArchivo(@Value("${triurg.importar}") String archivo, IngresoService servicio) {
        return args -> {
            var resultado = servicio.importar(leer(Path.of(archivo)));
            System.out.printf("Importados: %d | Existentes: %d | Nuevos con signos incompletos: %d%n",
                resultado.importados(), resultado.existentes(), resultado.incompletos());
        };
    }

    List<Legado> leer(Path ruta) throws IOException {
        try (var lector = new PushbackReader(Files.newBufferedReader(ruta, StandardCharsets.UTF_8))) {
            int inicial = lector.read();
            if (inicial != -1 && inicial != '\ufeff') {
                lector.unread(inicial);
            }
            try (var csv = FORMATO.parse(lector)) {
                if (!csv.getHeaderNames().containsAll(COLUMNAS)) {
                    throw new IllegalArgumentException("El CSV no contiene las columnas requeridas del legado.");
                }
                var filas = new ArrayList<Legado>();
                for (CSVRecord registro : csv) {
                    try {
                        filas.add(convertir(registro));
                    } catch (RuntimeException error) {
                        throw new IllegalArgumentException("Revisa el formato del registro CSV " + registro.getRecordNumber() + ".");
                    }
                }
                return filas;
            }
        }
    }

    private Legado convertir(CSVRecord fila) {
        String id = texto(fila, "id_ingreso", 50, true);
        var datos = new DatosPersonales(texto(fila, "paciente", 180, true), texto(fila, "documento", 40, true),
            Integer.parseInt(fila.get("edad").replaceFirst("(?i)\\s+años?$", "")));
        Instant llegada = fecha(fila.get("fecha")).atTime(hora(fila.get("hora_llegada"))).atZone(BOGOTA).toInstant();
        String[] tension = fila.get("ta").split("[/-]", -1);
        if (!fila.get("ta").isBlank() && tension.length != 2) {
            throw new IllegalArgumentException("Formato de tensión inválido.");
        }
        var signos = new Signos(entero(fila.get("fc")), entero(fila.get("fr")),
            tension.length == 2 ? entero(tension[0]) : null, tension.length == 2 ? entero(tension[1]) : null,
            fila.get("temp").isBlank() ? null : new BigDecimal(fila.get("temp").replace(',', '.')),
            entero(fila.get("sat").replace("%", "")));
        int nivel = switch (fila.get("nivel").toLowerCase(Locale.ROOT)) {
            case "i", "1", "uno" -> 1;
            case "ii", "2", "dos" -> 2;
            case "iii", "3", "tres" -> 3;
            case "iv", "4", "cuatro" -> 4;
            case "v", "5", "cinco" -> 5;
            default -> throw new IllegalArgumentException("Nivel inválido.");
        };
        Estado estado = switch (fila.get("estado").toUpperCase(Locale.ROOT).replaceAll("\\s+", " ")) {
            case "EN ESPERA" -> Estado.EN_ESPERA;
            case "EN ATENCIÓN", "EN ATENCION" -> Estado.EN_ATENCION;
            case "RETIRADO SIN ATENCIÓN", "RETIRADO SIN ATENCION" -> Estado.RETIRADO;
            case "EGRESADO" -> Estado.EGRESADO;
            default -> throw new IllegalArgumentException("Estado inválido.");
        };
        return new Legado(id, datos, llegada, estado, nivel, signos, texto(fila, "observaciones", 1000, false));
    }

    private static LocalDate fecha(String valor) {
        if (valor.contains("/")) {
            return LocalDate.parse(valor, DIA_MES_ANO);
        }
        if (valor.matches("\\d{2}-[a-zA-Z]{3}-\\d{4}")) {
            String[] partes = valor.toLowerCase(Locale.ROOT).split("-");
            return LocalDate.of(Integer.parseInt(partes[2]), MESES.indexOf(partes[1]) + 1, Integer.parseInt(partes[0]));
        }
        return LocalDate.parse(valor);
    }

    private static LocalTime hora(String valor) {
        String compacta = valor.toLowerCase(Locale.ROOT).replaceAll("[.\\s]", "");
        if (compacta.matches("\\d{4}")) {
            return LocalTime.of(Integer.parseInt(compacta.substring(0, 2)), Integer.parseInt(compacta.substring(2)));
        }
        if (compacta.endsWith("am") || compacta.endsWith("pm")) {
            return LocalTime.parse(compacta.replaceFirst("([ap]m)$", " $1").toUpperCase(Locale.ROOT), HORA_12);
        }
        if (compacta.matches("\\d:\\d{2}")) {
            compacta = "0" + compacta;
        }
        return LocalTime.parse(compacta);
    }

    private static Integer entero(String valor) {
        return valor.isBlank() ? null : Integer.valueOf(valor.strip());
    }

    private static String texto(CSVRecord registro, String campo, int limite, boolean requerido) {
        String valor = registro.get(campo).strip();
        if (valor.length() > limite || (requerido && valor.isEmpty())) {
            throw new IllegalArgumentException("Texto inválido.");
        }
        return valor.isEmpty() ? null : valor;
    }
}
