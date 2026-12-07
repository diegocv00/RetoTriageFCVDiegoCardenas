# RetoTriageFCVDiegoCardenas · TRIURG

Aplicación interna para registrar ingresos a urgencias, clasificarlos y atender la cola por prioridad. Usa Java 25, Spring Boot 4.1, JdbcClient, Flyway, H2 embebida y React 19.3 con TypeScript y Vite.

## Arranque local

Instala JDK 25, Maven y Node.js 24 LTS. Ejecuta los comandos desde la raíz del repositorio.

```powershell
npm --prefix frontend ci
npm --prefix frontend run build
mvn -f backend/pom.xml -Pweb verify
java -jar backend/target/triurg.jar --spring.profiles.active=demo
```

Abre [TRIURG](http://127.0.0.1:8080). H2 se inicia dentro de Java y guarda el archivo en `datos-locales/triurg.mv.db`. En desarrollo, también puedes ejecutar el backend con `mvn -f backend/pom.xml spring-boot:run "-Dspring-boot.run.profiles=demo"` y Vite en otra terminal con `npm --prefix frontend run dev`.

| Perfil de demostración | Usuario      | Contraseña      | Funciones                                                           |
| ---------------------- | ------------ | --------------- | ------------------------------------------------------------------- |
| Admisiones             | `admisiones` | `Demo-adm-2026` | Registrar, corregir, retirar y anular ingresos pendientes de triage |
| Triage                 | `triage`     | `Demo-tri-2026` | Registrar signos vitales, clasificar y asignar módulo               |
| Atención               | `atencion`   | `Demo-ate-2026` | Llamar al siguiente paciente y registrar egresos                    |

Los tres perfiles pueden consultar la cola y la trazabilidad. El perfil `demo` está destinado a la ejecución de prueba en el equipo local. Para usar cuentas propias, arranca sin ese perfil y configura `TRIURG_USUARIOS` con entradas `usuario:PERFIL:clave` separadas por punto y coma. Define claves individuales al importar y consultar datos identificables. `TRIURG_MODULOS` admite entradas `id:nombre` separadas por comas. `TRIURG_DB_URL` permite cambiar la ubicación del archivo H2. En el arranque se crea el esquema con Flyway.

### Pantalla para pacientes

Abre la [sala de espera pública](http://127.0.0.1:8080/sala) en un teléfono o monitor. La pantalla muestra el último llamado activo, el próximo turno en espera y los módulos correspondientes. Se actualiza cada cinco segundos mientras la pestaña está visible. Puedes abrirla desde **Vista para pacientes** en el tablero del personal.

## Importar los ingresos del reto

Con la aplicación detenida, usa el CSV local entregado con el reto. El archivo de datos y el original del correo están excluidos de Git y de la imagen.

```powershell
java -jar backend/target/triurg.jar "--triurg.importar=datos-legado.csv"
```

El importador indica cuántos ingresos añadió, cuántos existían y cuántos nuevos tienen signos faltantes. Puedes volver a ejecutarlo con el mismo archivo. Mantiene distintos ingresos de un mismo documento y conserva los estados históricos. La fecha y hora del CSV se interpretan en la zona de Bogotá. Si a un turno histórico en espera le falta módulo, Atención lo asigna al llamarlo.

Las fuentes del flujo quedan en [acta de reunión](docs/reuniones/acta-reunion-urgencias.md) y [correo de coordinación](docs/reuniones/correo-coordinacion-urgencias.txt). La corrección del correo fija el límite interno de triage III en 60 minutos. La aplicación registra el nivel elegido por el personal de triage.

## API REST

Prefijo `/api/v1`. Los instantes se devuelven en ISO 8601 y la interfaz los muestra en hora de Bogotá.

| Método y ruta                       | Operación                                                |
| ----------------------------------- | -------------------------------------------------------- |
| `GET /csrf`                         | Obtener el token y el nombre de la cabecera CSRF         |
| `POST /sesion`                      | Iniciar sesión con formulario `username` y `password`    |
| `GET /sesion`, `POST /sesion/salir` | Consultar sesión y cerrar sesión                         |
| `POST /ingresos`                    | Crear un ingreso y asignar turno                         |
| `GET /ingresos?q=&estado=&pagina=0` | Buscar y paginar ingresos por nombre, documento o estado |
| `GET /ingresos/{id}`                | Leer datos, signos y trazabilidad                        |
| `PUT /ingresos/{id}`                | Corregir datos personales                                |
| `DELETE /ingresos/{id}`             | Anular lógicamente un ingreso pendiente                  |
| `PUT /ingresos/{id}/triage`         | Clasificar o reclasificar y asignar módulo               |
| `PUT /ingresos/{id}/estado`         | Registrar retiro o egreso                                |
| `GET /cola`, `POST /cola/llamados`  | Consultar la cola y confirmar el inicio de atención      |
| `GET /modulos`                      | Leer el catálogo de módulos activos                      |

Conserva la cookie de sesión y envía el token CSRF en los métodos de escritura. Consulta un token nuevo después del inicio de sesión. El registro inicial devuelve `201` y la anulación `204`. Las modificaciones usan el campo `version` de la respuesta más reciente. Un `409` indica que hubo un cambio concurrente o que la transición no es válida.

Ejemplos de cuerpos JSON:

```json
{
  "crearIngreso": { "nombre": "Andrea Prueba", "documento": "SINTETICO-001", "edad": 30 },
  "corregirIngreso": {
    "datos": { "nombre": "Andrea Prueba", "documento": "SINTETICO-001", "edad": 31 },
    "version": 0
  },
  "clasificar": {
    "nivel": 3,
    "moduloId": 1,
    "fc": 82,
    "fr": 20,
    "sistolica": 118,
    "diastolica": 76,
    "temperatura": 36.5,
    "saturacion": 97,
    "version": 1
  },
  "llamar": { "ingresoId": 1, "version": 2 },
  "egresar": { "estado": "EGRESADO", "version": 3 },
  "anularPendiente": { "motivo": "Se registró por error", "version": 0 }
}
```

## Verificaciones y publicación

- **Backend** ejecuta las pruebas HTTP de API, perfiles, concurrencia y tiempos con H2 en memoria.
- **Frontend** ejecuta lint, pruebas de interfaz y un build reproducible con `npm ci`.
- **Typecheck** comprueba por separado los tipos de la aplicación y de las pruebas de TypeScript.
- **Base de datos** usa un archivo H2 temporal para verificar Flyway, reimportación y persistencia tras reiniciar.
- **Flujo integrado** construye la imagen y ejecuta los tres perfiles con Playwright en Chromium, incluidos foco, vista móvil y revisión de accesibilidad.
- **Publicación** etiqueta la imagen ya probada con el SHA del commit y verifica que arranque después de descargarla por digest. Se ejecuta desde `main` tras pasar los checks. El resultado queda en el [paquete público de GHCR](https://github.com/users/diegocv00/packages/container/package/triurg-entrega).

Para reproducir las verificaciones de frontend:

```powershell
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test
Set-Location frontend
npx playwright install chromium
$env:TRIURG_E2E_URL = "http://127.0.0.1:8080"
npm run test:e2e
```

Ejecuta Playwright sobre una instancia de demostración con H2 vacía y separada de los datos legados. Si usas la imagen, monta un volumen Docker en `/data` para conservar los ingresos entre contenedores.

## Contribuir

Agrupa en cada commit los archivos que resuelven el mismo cambio y escribe un mensaje que explique el resultado. Separa los cambios de formato de los cambios de comportamiento. Al hacer push, envía juntos los commits que completan el mismo ajuste del proyecto.

Usa `npm --prefix frontend run format` para formatear el código del frontend y del backend. En CI, `npm --prefix frontend run format:check` comprueba el formato sin reescribir los archivos.
