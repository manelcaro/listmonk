# Reload de ajustes en caliente

El `PUT` de ajustes escribe `listmonk.lm_settings` y, si no hay campaña en curso, manda `SIGHUP`. [cmd/settings.go](../../cmd/settings.go) llama a `handleSettingsRestart`. [cmd/init.go](../../cmd/init.go) `awaitReload` cierra el servidor HTTP, el gestor de campañas, el pool de Postgres y los mensajeros, y sustituye el proceso (`syscall.Exec` en Linux, proceso nuevo y `os.Exit` en Windows).

El comportamiento actual está descrito en [config_original.md](config_original.md).

Ese reinicio existe porque, al arrancar, [cmd/main.go](../../cmd/main.go) carga flags, `config.toml`, `LISTMONK_*` y la fila agregada de `lm_settings` en el `koanf` global, y cada `init*` copia esos valores a su propio struct. Después del arranque nadie vuelve a leer la tabla.

```mermaid
flowchart TD
  save[PUT settings] --> db[lm_settings]
  db --> running{Hay campaña en curso}
  running -->|no| write[Mutex de escritura: actualiza vigente]
  write --> queue[Encola el evento]
  running -->|si| shadow[Sustituye el shadow]
  shadow --> wait[Al acabar las campañas]
  wait --> sync[Mutex de escritura: shadow pasa a vigente]
  sync --> queue
  queue --> list[Lista de suscriptores]
  list --> method[Llama al metodo de cada objeto]
```

## Mutex y shadow

Hay una sola zona de exclusión mutua, un `sync.RWMutex`, sobre el struct vigente. No hay dos mutex. Cambia el modo de acceso y su prioridad.

El acceso de lectura entra en la zona junto con otras lecturas. Dos lecturas no se bloquean entre sí. El acceso de escritura tiene prioridad: cuando espera, no entran lecturas nuevas. Las lecturas que ya están dentro acaban. Después la escritura ocupa la zona sola, actualiza el struct de una vez y la suelta.

Hay dos structs. El vigente es el que se lee dentro de esa zona. El shadow es el guardado que todavía no se aplica.

- Si no hay ninguna campaña en curso, el acceso de escritura actualiza el vigente y, al soltar la zona, se encola el evento. El `PUT` espera a que la lista termine de llamar a los métodos.
- Si hay una campaña en curso, el `PUT` escribe la fila y deja el struct nuevo en el shadow. El vigente no cambia. No se encola el evento. Otro guardado mientras la campaña sigue sustituye ese shadow. Los lectores siguen viendo el vigente, también el lote y el ritmo de la campaña en curso.
- Cuando ya no queda ninguna campaña en ejecución, el acceso de escritura copia el shadow al vigente y lo vacía. En ese momento se encola el evento. La lista llama al método de cada suscriptor con el vigente ya sincronizado.

Lo que el proceso lee al arrancar desde `config.toml`, los flags o `LISTMONK_*` no entra en el evento. Solo cambia cuando el proceso vuelve a cargarse. El evento lleva las claves de `lm_settings`.

## Decisiones

- Base: un `*Config` vigente para los campos que se leen en cada uso, un shadow si hay campaña en curso, y una cola con una lista de suscriptores. Cada suscriptor registra al arrancar su método y las claves que le importan. Al publicar el vigente se comparan las claves con el vigente anterior. Solo se llama al método de quien tiene alguna clave distinta. El evento lleva el `*Config` y la lista de claves que han cambiado. Si ninguna clave de un suscriptor ha cambiado, ese objeto no se toca.
- Alcance: las claves de `lm_settings`. Lo que viene de `config.toml`, de los flags o de `LISTMONK_*` no entra en el evento y solo cambia al cargar el proceso.
- Si el método de un suscriptor falla, el recorrido se detiene y el método devuelve un `error`. El proceso sigue. El `PUT` responde con ese error. La pantalla de ajustes lo muestra y el formulario queda editable para guardar otra configuración. Ese guardado encola un evento nuevo y la lista vuelve a recorrerse desde el principio. No se deshacen los métodos que ya habían tenido éxito. No se usa `panic`.
- El buzón de rebotes registra las claves del buzón. Si ninguna ha cambiado, el método no se llama y el `Scan` sigue. Si han cambiado, el evento llega al objeto. Si hay un `Scan` en curso, el objeto lo termina con la configuración vieja y guarda la nueva. Al acabar ese `Scan` aplica la nueva y el ciclo siguiente ya usa el buzón nuevo. El `PUT` no espera a ese `Scan`. Si esa aplicación falla, el error se escribe en el log del proceso. La pantalla de ajustes no lo muestra.
- Las sesiones ya guardadas en `lm_sessions` conservan su TTL. La duración nueva vale para la cookie que se cree después.
- `internal.secret_key` sigue fuera del reload. El API ya rechaza cambiarla en [cmd/settings.go](../../cmd/settings.go).
- El guardado no envía `SIGHUP` ni marca `needs_restart`. `POST /api/admin/reload` se conserva como reinicio explícito del proceso.
- Las rutas que hoy se montan solo si un flag estaba activo al arrancar quedan siempre registradas. El handler consulta el `*Config` y responde que la función no está activa.
- El idioma se actualiza en el mismo `*i18n.I18n`. El mensaje cuyo cuerpo ya está en la cola de campaña sale como se renderizó. El lote siguiente lee el vigente. Si el mensajero de una campaña en curso desaparece, esa campaña se pausa y el `Push` ya entrado acaba en el pool viejo. El cliente OIDC nuevo sustituye al viejo cuando el proveedor ha respondido.

Estas decisiones están confirmadas.

## Lectores del Config compartido

Estos dejan de guardar copia y leen el campo del `*Config` común en cada uso:

- `App.cfg` en los handlers de `cmd/`.
- `manager.cfg` en [internal/manager/manager.go](../../internal/manager/manager.go) y [internal/manager/pipe.go](../../internal/manager/pipe.go). El mensaje cuyo cuerpo ya está en `campMsgQ` sale como se renderizó. El lote siguiente lee el `*Config`.
- `core.consts` en [internal/core/core.go](../../internal/core/core.go): confirmación de opt-in, acciones de rebote, caché de consultas lentas.
- El cierre de `makeOptinNotifyHook` en [cmd/subscribers.go](../../cmd/subscribers.go). Hoy captura `privacy.unsubscribe_header` por valor.

`app.message_rate`, el lote, la ventana deslizante y el tope de errores leen el vigente dentro de la zona, en acceso de lectura. Mientras hay campaña, siguen con el vigente anterior. `app.concurrency` cambia en el método del gestor, cuando llega el evento: arranca o para workers. El canal de mensajes no se cierra ni se redimensiona.

## Suscriptores, en este orden

Este orden está confirmado. Si un método falla, los que van detrás no se llaman en ese guardado.

1. Idioma, mutando el mismo `*i18n.I18n`. Las plantillas cierran sobre ese puntero. Sustituirlo dejaría las ya compiladas en el idioma viejo. Firmante y `UrlConfig` en el mismo paso. Los enlaces ya generados no se reescriben.
2. Consultas de analítica. [cmd/init.go](../../cmd/init.go) `prepareQueries` elige el SQL total o único según `privacy.individual_tracking` y prepara el statement. Hay que preparar el otro juego y cambiar el puntero de `queries`.
3. Mensajeros SMTP y postback. El `Push` que ya entró acaba en el pool viejo. El siguiente usa el nuevo. Si el mensajero de una campaña en curso desaparece, esa campaña se pausa.
4. Medios, captcha, listas de dominios del importador, notificaciones y webhook de eventos. [internal/notifs/notifs.go](../../internal/notifs/notifs.go) hoy aborta si `Initialize` se llama otra vez. Hace falta un método que cambie remitente, destinatarios y el `Emailer` bajo el mismo mutex del envío. [internal/eventhook/queue.go](../../internal/eventhook/queue.go) ya tiene contexto cancelable.
5. Auth y rebotes. OIDC solo se sustituye cuando el proveedor nuevo ha respondido. El buzón, en [internal/bounce/bounce.go](../../internal/bounce/bounce.go), aplica el cambio al terminar el `Scan` en curso.
6. Cron de la caché de consultas lentas y la goroutine de `app.check_updates`, que hoy solo nace si el flag estaba activo al arrancar.
7. Rutas y CORS en [cmd/handlers.go](../../cmd/handlers.go) y el estático de subidas en `initHTTPServer`. CORS, webhooks de rebote, OIDC, archivo público y el directorio de subidas dejan de depender del valor de arranque. Cambiar de disco a S3 sustituye el handler del fichero.

## Interfaz

[web/src/admin/Settings.jsx](../../web/src/admin/Settings.jsx) deja de llamar a `awaitRestart` y de mostrar el botón como reinicio. Si no hay campaña, el `PUT` responde cuando la lista ha terminado. Si hay campaña, el `PUT` responde al dejar el shadow, y la respuesta dice que la configuración se aplicará al acabar la campaña. Si un método falla, el texto del error queda visible en la página y el botón de guardar vuelve a poder enviarse. El banner de [web/src/admin/Layout.jsx](../../web/src/admin/Layout.jsx) deja de pedir un reinicio del proceso. Las pruebas de [tests/specs/settings.spec.js](../../tests/specs/settings.spec.js) que esperan la caída del proceso se reescriben para esperar la respuesta del `PUT`.
