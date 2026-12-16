# Configuración original

Consulta de partida: resumir cómo el proceso carga las variables desde la base de datos al arrancar, y cómo el guardado de ajustes provoca el reinicio.

## Carga al arrancar

`initApp` en [cmd/main.go](../../cmd/main.go) llena un único mapa `koanf` llamado `ko`. Cada fuente posterior pisa la clave que ya existía.

1. Flags de línea de comandos (`initFlags`).
2. Ficheros `config.toml` (`initConfigFiles`).
3. Variables de entorno `LISTMONK_*`.
4. Conexión a Postgres con las claves `db.*` de ese mapa (`initDB`).
5. Consulta `get-settings` de [queries/misc.sql](../../queries/misc.sql): `SELECT JSON_OBJECT_AGG(key, value) FROM lm_settings`. `initSettings` en [cmd/init.go](../../cmd/init.go) desanida las claves con punto (`app.root_url` pasa a `app` → `root_url`) y las carga en `ko`. Una clave presente en la tabla sustituye a la del fichero o del entorno.
6. `prepareQueries` prepara los SQL. `privacy.individual_tracking`, ya mezclado en `ko`, elige conteos totales o únicos.

`main` copia entonces el mapa a objetos que viven hasta que el proceso termina. A partir de ahí las peticiones no vuelven a leer `lm_settings`.

```mermaid
flowchart TD
  flags[Flags] --> ko[koanf ko]
  toml[config.toml] --> ko
  env[LISTMONK_*] --> ko
  ko --> dbconn[Conexion Postgres]
  dbconn --> settings["lm_settings JSON_OBJECT_AGG"]
  settings --> ko
  ko --> queries[prepareQueries]
  ko --> copies[Copias de arranque]
  copies --> cfg[App.cfg y UrlConfig]
  copies --> manager[manager.cfg]
  copies --> core[core.consts]
  copies --> smtp[Mensajeros SMTP y postback]
  copies --> otros[Medios captcha auth rebotes cron i18n notifs]
  copies --> http[Rutas HTTP y servidor]
```

Las copias salen de estas funciones de [cmd/init.go](../../cmd/init.go) y de [cmd/main.go](../../cmd/main.go): `initConstConfig`, `initUrlConfig`, `initI18n`, `initMediaStore`, `initCore`, `initSMTPMessengers`, `initPostbackMessengers`, `initCampaignManager`, `initImporter`, `initAuth`, `initBounceManager`, `initNotifs`, `initCron`, `initHTTPServer` e `initHTTPHandlers`.

`makeOptinNotifyHook` en [cmd/subscribers.go](../../cmd/subscribers.go) captura `privacy.unsubscribe_header` por valor dentro del cierre.

## Guardado y reinicio

`UpdateSettings` y `UpdateSettingsByKey` en [cmd/settings.go](../../cmd/settings.go) validan el cuerpo, escriben la tabla y llaman a `handleSettingsRestart`.

- Si `manager.HasRunningCampaigns` es cierto, el proceso sigue igual. Se marca `needsRestart` y la respuesta lleva `needs_restart: true`. La interfaz muestra el aviso de [web/src/admin/Layout.jsx](../../web/src/admin/Layout.jsx). El reinicio llega cuando alguien llama a `POST /api/admin/reload`.
- Si no hay campaña en curso, a los 500 ms se envía `SIGHUP` por `chReload`.

`awaitReload` en [cmd/init.go](../../cmd/init.go) recibe la señal. El cierre para el webhook de eventos, apaga el servidor HTTP (un segundo de margen), cierra el gestor de campañas, el pool de Postgres y los mensajeros. Espera esa función como mucho tres segundos. Después sustituye el proceso:

- En Linux, `syscall.Exec` reemplaza la imagen y conserva el PID.
- En Windows arranca otro proceso con los mismos argumentos y el actual hace `os.Exit(0)`.

El proceso nuevo repite la carga del apartado anterior y lee la fila ya actualizada.

```mermaid
flowchart TD
  put[PUT /api/settings] --> write[UPDATE lm_settings]
  write --> running{Campaña en curso}
  running -->|si| flag[needs_restart true]
  flag --> banner[Aviso en la interfaz]
  banner --> manual[POST /api/admin/reload]
  running -->|no| sighup[SIGHUP a los 500 ms]
  manual --> sighup
  sighup --> close[Cierra HTTP gestor Postgres mensajeros]
  close --> spawn[Sustituye el proceso]
  spawn --> boot[Arranque nuevo y lectura de lm_settings]
```

La pantalla de [web/src/admin/Settings.jsx](../../web/src/admin/Settings.jsx), cuando la respuesta no trae `needs_restart`, llama a `awaitRestart` en [web/src/admin/settings/common.jsx](../../web/src/admin/settings/common.jsx). Esa función espera un segundo y sondea `GET /api/health` hasta que el proceso nuevo responde, con un tope de unos 60 segundos.
