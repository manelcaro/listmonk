# listmonk

This repository is a fork of [knadh/listmonk](https://github.com/knadh/listmonk): a self-hosted newsletter and mailing list manager. The data lives in PostgreSQL. The source of this fork is [manelcaro/listmonk](https://github.com/manelcaro/listmonk).

The program in this fork has two parts. Nginx serves a React frontend. The Go program answers JSON, composes the messages, and sends them. The database schema is created and upgraded by `install.py` in listmonk-deploy.

![listmonk dashboard](docs/images/dashboard.png)

## What it does

- Lists, subscribers, and SQL segmentation on `listmonk.lm_subscribers`
- Campaigns in rich text, HTML, Markdown, plain text, and a visual editor
- Visual campaign and template editing with `@manelcaro/email-builder-js`
- Public subscription forms, opt-in, unsubscribe, and a public archive
- Transactional messages, media, bounces, users, roles, and OIDC
- SMTP and other messengers, with open and click tracking
- An outbound webhook for subscription, subscriber, bounce, and campaign events
- Charts of lists and campaigns drawn with Recharts

Saving settings applies the new values in the running process. When a campaign is running, the new values wait until that campaign finishes. `POST /api/admin/reload` restarts the process when an operator asks for it.

## Parts

| Part | Contents |
| --- | --- |
| `web` | Nginx with the React build of `web/`: the admin panel, the login pages, and the public subscription and archive pages. It forwards the API, tracking, RSS, and webhooks to Go. Its configuration is [web/nginx.conf](web/nginx.conf) |
| `app` | The Go program in `cmd/` and `internal/`: JSON API, message composition, sending, tracking, RSS, webhooks, and OIDC |

The tables live in the `listmonk` schema, with names such as `listmonk.lm_subscribers` and `listmonk.lm_settings`. A subscriber query names those columns as `lm_subscribers.email`.

`install.py` in listmonk-deploy creates and upgrades the database. `./listmonk --install` and `./listmonk --upgrade` stop with an error.

## Installation

### Docker

[docker-compose.yml](docker-compose.yml) builds both images from this source and connects to an existing PostgreSQL server. The database must already have this catalog installed.

```shell
make dist
LISTMONK_DB_HOST=db.example.com docker compose up -d --build
```

Visit `http://localhost:9000`. On an installed database without users, `/admin/login` asks for the first super admin.

`app.root_url` in Settings > General must be the public address of Nginx, because the links in e-mails point there.

### Binary

`make dist` builds `listmonk`, a binary with the SQL queries, the e-mail templates, and the language files. It serves the JSON API on `app.address`.

The pages are the build of `web/`:

```shell
cd web && npm ci && npm run build
```

Serve `web/dist` with Nginx and [web/nginx.conf](web/nginx.conf) in front of the binary. Outside Docker, set `$go_app` in that file to the address of the binary, for example `http://127.0.0.1:9000`, and remove the `resolver` line, which points to Docker's DNS.

Copy `config.toml.sample` to `config.toml` and set `[db]`. The database must already have this catalog.

## Development

Requirements: Go 1.27.3 or newer (`go.mod`), Node.js and npm, and a PostgreSQL database with this catalog.

1. Copy `config.toml.sample` as `config.toml` and set the `[db]` connection.
2. Start the backend with `make run`. It listens on `app.address`, `localhost:9000` by default.
3. Start the frontend: `cd web && npm ci && npm run dev`. Open `http://localhost:5173/admin`. Vite forwards `/api` and the other Go paths to `127.0.0.1:9000`.
4. Set `app.root_url` in Settings > General to `http://localhost:5173`.

The longer notes are in [docs/docs/content/developer-setup.md](docs/docs/content/developer-setup.md). The backend is written in Go. The frontend is React, built with Vite, in `web/`.

## Ramas y remotos

El remoto `upstream` ya está añadido y actualizado. `listmonk-original` y `upstream/master` apuntan al mismo commit: `1c53af73`, el `master` actual de [knadh/listmonk](https://github.com/knadh/listmonk).

El cambio de ramas queda así:

- Trabajas en `master`. Esa rama tiene tu código y coincide con `origin/master`.
- El proyecto original está en `listmonk-original`.
- Git conoce dos remotos: `origin`, tu GitHub, y `upstream`, el listmonk original.

Cuando el original avance:

```bash
git fetch upstream
git checkout listmonk-original
git merge --ff-only upstream/master
git push origin listmonk-original
```

## License

listmonk is licensed under the AGPL v3 license.
