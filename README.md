<a href="https://zerodha.tech"><img src="https://zerodha.tech/static/images/github-badge.svg" align="right" /></a>

[![listmonk-logo](https://user-images.githubusercontent.com/547147/231084896-835dba66-2dfe-497c-ba0f-787564c0819e.png)](https://listmonk.app)

listmonk is a standalone, self-hosted, newsletter and mailing list manager. It is fast, feature-rich, and packed into a single binary. It uses a PostgreSQL database as its data store.

[![listmonk-dashboard](https://github.com/user-attachments/assets/689b5fbb-dd25-4956-a36f-e3226a65f9c4)](https://listmonk.app)

Visit [listmonk.app](https://listmonk.app) for more info. Check out the [**live demo**](https://demo.listmonk.app).

## Installation

listmonk runs as two parts:

| Part | Contents |
| --- | --- |
| `web` | Nginx with the React build of `web/`: the admin panel, the login pages, and the public subscription and archive pages. It forwards the API, tracking, RSS, and webhooks to Go. Its configuration is [web/nginx.conf](web/nginx.conf) |
| `app` | The Go program: JSON API, message composition, sending, tracking, RSS, webhooks, and OIDC. It has no HTML pages of its own |

The Go program does not create or upgrade the database. `install.py` in listmonk-deploy does.

### Docker

[docker-compose.yml](docker-compose.yml) builds both images from this source and connects to an existing PostgreSQL server.

```shell
make dist
LISTMONK_DB_HOST=db.example.com docker compose up -d --build
```

Visit `http://localhost:9000`. On an installed database without users, `/admin/login` asks for the first super admin.

### Binary

`make dist` builds `listmonk`, a binary with the SQL queries, the e-mail templates, and the language files. It serves the JSON API on `app.address`. The pages are the build of `web/` (`cd web && npm ci && npm run build`), served by Nginx with `web/nginx.conf` in front of the binary.

__________________


## Developers
listmonk is free and open source software licensed under AGPLv3. If you are interested in contributing, refer to the [developer setup](docs/docs/content/developer-setup.md). The backend is written in Go. The frontend is React, built with Vite, in `web/`.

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
