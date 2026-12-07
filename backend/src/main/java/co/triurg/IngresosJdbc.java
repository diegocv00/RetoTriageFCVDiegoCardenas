package co.triurg;

import static co.triurg.Urgencias.*;
import static org.springframework.http.HttpStatus.NOT_FOUND;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

/** Lee y escribe los ingresos, los módulos y el historial en la base H2. */
@Repository
class IngresosJdbc {

    private static final int TAMANO_PAGINA = 25;
    private static final String INGRESOS = """
    SELECT i.*, m.nombre AS modulo_nombre
    FROM ingreso i LEFT JOIN modulo m ON i.modulo_id = m.id
    """;
    private static final String ORDEN_COLA =
        " WHERE i.estado = 'EN_ESPERA' ORDER BY i.nivel, i.llegada, i.id";

    private final JdbcClient db;

    IngresosJdbc(JdbcClient db) {
        this.db = db;
    }

    /** Reserva la cola mientras se guarda un cambio que afecta al siguiente turno. */
    void bloquearCola() {
        db.sql("SELECT id FROM bloqueo_cola WHERE id = 1 FOR UPDATE").query(Integer.class).single();
    }

    Ingreso buscar(long id) {
        return db
            .sql(INGRESOS + " WHERE i.id = :id")
            .param("id", id)
            .query(this::mapear)
            .optional()
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Ingreso no encontrado."));
    }

    Pagina listar(String texto, @Nullable Estado estado, int pagina) {
        String busqueda = texto.strip().toLowerCase(Locale.ROOT);
        String filtroEstado = estado == null ? "" : " AND i.estado = :estado";
        var consulta = db
            .sql(
                INGRESOS +
                    """
                     WHERE (LOCATE(:texto, LOWER(i.nombre)) > 0 OR LOCATE(:texto, LOWER(i.documento)) > 0
                            OR :sinFiltro = TRUE)
                    """ +
                    filtroEstado +
                    """
                     ORDER BY i.llegada DESC, i.id DESC OFFSET :offset ROWS FETCH NEXT :limite ROWS ONLY
                    """
            )
            .param("texto", busqueda)
            .param("sinFiltro", busqueda.isEmpty())
            .param("offset", (long) pagina * TAMANO_PAGINA)
            .param("limite", TAMANO_PAGINA + 1);
        if (estado != null) {
            consulta.param("estado", estado.name());
        }
        List<Ingreso> resultados = consulta.query(this::mapear).list();
        boolean hayMas = resultados.size() > TAMANO_PAGINA;
        return new Pagina(hayMas ? resultados.subList(0, TAMANO_PAGINA) : resultados, pagina, hayMas);
    }

    List<Ingreso> enEspera() {
        return db
            .sql(INGRESOS + ORDEN_COLA)
            .query(this::mapear)
            .list();
    }

    Optional<Ingreso> siguiente() {
        return db
            .sql(INGRESOS + ORDEN_COLA + " FETCH FIRST 1 ROW ONLY")
            .query(this::mapear)
            .optional();
    }

    /** Lee la cola en el mismo orden, proyectando únicamente los campos públicos. */
    List<TurnoPublico> esperaPublica() {
        return db
            .sql(
                """
                SELECT i.id, m.nombre AS modulo
                FROM ingreso i LEFT JOIN modulo m ON i.modulo_id = m.id
                """ + ORDEN_COLA
            )
            .query((rs, fila) -> new TurnoPublico(codigoTurno(rs.getLong("id")), rs.getString("modulo")))
            .list();
    }

    /** Muestra los cuatro llamados más recientes de pacientes que siguen en atención. */
    List<TurnoPublico> llamadosPublicos() {
        return db
            .sql(
                """
                SELECT i.id, m.nombre AS modulo
                FROM evento_ingreso e
                JOIN ingreso i ON e.ingreso_id = i.id
                JOIN modulo m ON i.modulo_id = m.id
                WHERE e.tipo = 'LLAMADO' AND i.estado = 'EN_ATENCION'
                ORDER BY e.fecha DESC, e.id DESC FETCH FIRST 4 ROWS ONLY
                """
            )
            .query((rs, fila) -> new TurnoPublico(codigoTurno(rs.getLong("id")), rs.getString("modulo")))
            .list();
    }

    List<Modulo> modulosActivos() {
        return db
            .sql("SELECT id, nombre FROM modulo WHERE activo = TRUE ORDER BY id")
            .query(Modulo.class)
            .list();
    }

    boolean moduloActivo(int id) {
        return db
            .sql("SELECT activo FROM modulo WHERE id = :id")
            .param("id", id)
            .query(Boolean.class)
            .optional()
            .orElse(false);
    }

    void desactivarModulos() {
        db.sql("UPDATE modulo SET activo = FALSE").update();
    }

    void guardarModulo(Modulo modulo) {
        db.sql("MERGE INTO modulo (id, nombre, activo) KEY(id) VALUES (:id, :nombre, TRUE)")
            .param("id", modulo.id())
            .param("nombre", modulo.nombre())
            .update();
    }

    long registrar(DatosPersonales datos, Instant llegada) {
        var llaves = new GeneratedKeyHolder();
        db.sql(
            """
            INSERT INTO ingreso (nombre, documento, edad, llegada, estado)
            VALUES (:nombre, :documento, :edad, :llegada, 'PENDIENTE_TRIAGE')
            """
        )
            .param("nombre", datos.nombre().strip())
            .param("documento", datos.documento().strip())
            .param("edad", datos.edad())
            .param("llegada", fecha(llegada))
            .update(llaves, "ID");
        return Objects.requireNonNull(llaves.getKey(), "H2 no devolvió el ID del ingreso.").longValue();
    }

    boolean existeLegado(String id) {
        return db
            .sql("SELECT 1 FROM ingreso WHERE legado_id = :id")
            .param("id", id)
            .query(Integer.class)
            .optional()
            .isPresent();
    }

    long insertarLegado(Legado entrada) {
        var llaves = new GeneratedKeyHolder();
        Signos signos = entrada.signos();
        db.sql(
            """
            INSERT INTO ingreso (legado_id, nombre, documento, edad, llegada, estado, nivel, fc, fr,
                                 sistolica, diastolica, temperatura, saturacion, observaciones)
            VALUES (:legado, :nombre, :documento, :edad, :llegada, :estado, :nivel, :fc, :fr,
                    :sistolica, :diastolica, :temperatura, :saturacion, :observaciones)
            """
        )
            .param("legado", entrada.legadoId())
            .param("nombre", entrada.datos().nombre())
            .param("documento", entrada.datos().documento())
            .param("edad", entrada.datos().edad())
            .param("llegada", fecha(entrada.llegada()))
            .param("estado", entrada.estado().name())
            .param("nivel", entrada.nivel())
            .param("fc", signos.fc())
            .param("fr", signos.fr())
            .param("sistolica", signos.sistolica())
            .param("diastolica", signos.diastolica())
            .param("temperatura", signos.temperatura())
            .param("saturacion", signos.saturacion())
            .param("observaciones", entrada.observaciones())
            .update(llaves, "ID");
        return Objects.requireNonNull(
            llaves.getKey(),
            "H2 no devolvió el ID del ingreso importado."
        ).longValue();
    }

    int corregir(long id, Correccion cambio) {
        var datos = cambio.datos();
        return db
            .sql(
                """
                UPDATE ingreso SET nombre = :nombre, documento = :documento, edad = :edad, version = version + 1
                WHERE id = :id AND version = :version
                """
            )
            .param("id", id)
            .param("version", cambio.version())
            .param("nombre", datos.nombre().strip())
            .param("documento", datos.documento().strip())
            .param("edad", datos.edad())
            .update();
    }

    int clasificar(long id, Clasificacion c) {
        return db
            .sql(
                """
                UPDATE ingreso SET estado = 'EN_ESPERA', nivel = :nivel, modulo_id = :modulo, fc = :fc, fr = :fr,
                    sistolica = :sistolica, diastolica = :diastolica, temperatura = :temperatura,
                    saturacion = :saturacion, version = version + 1
                WHERE id = :id AND version = :version
                """
            )
            .param("id", id)
            .param("version", c.version())
            .param("nivel", c.nivel())
            .param("modulo", c.moduloId())
            .param("fc", c.fc())
            .param("fr", c.fr())
            .param("sistolica", c.sistolica())
            .param("diastolica", c.diastolica())
            .param("temperatura", c.temperatura())
            .param("saturacion", c.saturacion())
            .update();
    }

    int cambiarEstado(long id, long version, Estado estado, @Nullable Integer modulo) {
        return db
            .sql(
                """
                UPDATE ingreso SET estado = :estado, modulo_id = COALESCE(:modulo, modulo_id), version = version + 1
                WHERE id = :id AND version = :version
                """
            )
            .param("id", id)
            .param("version", version)
            .param("estado", estado.name())
            .param("modulo", modulo)
            .update();
    }

    /** Registra el estado que resultó del cambio, junto con la fecha y el operador. */
    void registrarEvento(
        Ingreso ingreso,
        Instant instante,
        String operador,
        String tipo,
        @Nullable String detalle
    ) {
        db.sql(
            """
            INSERT INTO evento_ingreso (ingreso_id, fecha, operador, tipo, estado, nivel, detalle)
            VALUES (:id, :fecha, :operador, :tipo, :estado, :nivel, :detalle)
            """
        )
            .param("id", ingreso.id())
            .param("fecha", fecha(instante))
            .param("operador", operador)
            .param("tipo", tipo)
            .param("estado", ingreso.estado().name())
            .param("nivel", ingreso.nivel())
            .param("detalle", detalle)
            .update();
    }

    List<Evento> historial(long id) {
        return db
            .sql(
                "SELECT fecha, operador, tipo, estado, nivel, detalle FROM evento_ingreso WHERE ingreso_id = :id ORDER BY id"
            )
            .param("id", id)
            .query((rs, fila) ->
                new Evento(
                    rs.getObject("fecha", OffsetDateTime.class).toInstant(),
                    rs.getString("operador"),
                    rs.getString("tipo"),
                    Estado.valueOf(rs.getString("estado")),
                    rs.getObject("nivel", Integer.class),
                    rs.getString("detalle")
                )
            )
            .list();
    }

    private Ingreso mapear(ResultSet rs, int fila) throws SQLException {
        long id = rs.getLong("id");
        Integer moduloId = rs.getObject("modulo_id", Integer.class);
        Modulo modulo = moduloId == null ? null : new Modulo(moduloId, rs.getString("modulo_nombre"));
        Signos signos = new Signos(
            rs.getObject("fc", Integer.class),
            rs.getObject("fr", Integer.class),
            rs.getObject("sistolica", Integer.class),
            rs.getObject("diastolica", Integer.class),
            rs.getBigDecimal("temperatura"),
            rs.getObject("saturacion", Integer.class)
        );
        String legado = rs.getString("legado_id");
        return new Ingreso(
            id,
            codigoTurno(id),
            legado,
            rs.getString("nombre"),
            rs.getString("documento"),
            rs.getInt("edad"),
            rs.getObject("llegada", OffsetDateTime.class).toInstant(),
            Estado.valueOf(rs.getString("estado")),
            rs.getObject("nivel", Integer.class),
            modulo,
            signos,
            legado != null && !signos.completos(),
            rs.getString("observaciones"),
            rs.getLong("version")
        );
    }

    private static OffsetDateTime fecha(Instant instante) {
        return instante.atOffset(ZoneOffset.UTC);
    }

    private static String codigoTurno(long id) {
        return "U-%05d".formatted(id);
    }
}
