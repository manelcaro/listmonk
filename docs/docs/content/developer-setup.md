# Developer setup
The app has two parts:

- The Go backend in `cmd/` and `internal/`. It answers JSON under `/api`, composes and sends the messages, and serves tracking, RSS, and webhooks.
- The React frontend in `web/`, built with [Vite](https://vite.dev). It renders the admin panel, the login pages, and the public subscription and archive pages.

In production, Nginx serves the React build and forwards the Go paths to the backend ([web/nginx.conf](https://github.com/knadh/listmonk/blob/master/web/nginx.conf)). In development, the Vite dev server forwards the same paths ([web/vite.config.js](https://github.com/knadh/listmonk/blob/master/web/vite.config.js)).


### Pre-requisites
- `go`
- `node` and `npm` (for the frontend in `web/`)
- Postgres database with the listmonk schema. The Go program does not install or upgrade it: `install.py` in listmonk-deploy does. `install.py create --config <file>` installs an empty database, and `install.py deploy --blank-db --db create` runs a blank database in a container on a target host and installs it.


### First time setup
`git clone https://github.com/knadh/listmonk.git`. The project uses go.mod, so it's best to clone it outside the Go src path.

1. Copy `config.toml.sample` as `config.toml` and set the `[db]` connection.
2. Start the backend with `make run`. It listens on `app.address`, `localhost:9000` by default.
3. Start the frontend: `cd web && npm ci && npm run dev`. Open `http://localhost:5173/admin`. Vite forwards `/api` and the other Go paths to `127.0.0.1:9000`.
4. Set `app.root_url` in Settings > General to `http://localhost:5173`. The links that Go writes in e-mails and redirects (opt-in, unsubscribe, password reset, e-mail verification, the subscription form) then open the React pages of the dev server.

Changes to Go need a restart of `make run`. Vite reloads the frontend on every change.

> [mailhog](https://github.com/mailhog/MailHog) is an excellent standalone mock SMTP server (with a UI) for testing and dev.


### Running the Docker dev environment

- Run `make build-dev-docker` once to build the dev container which bundles Go, Node.js, npm, Postgres, and Mailhog.
- Run `make run-dev-docker` to start it and enter its shell.
- The `db` service starts with an empty database. Install it once with `install.py create --config <file>` from a listmonk-deploy checkout mounted into the container. `install.py` needs Python 3.11 or newer and the PostgreSQL client. The `[db]` section of the file has `host = "db"` and the `listmonk-dev` user, password, and database.
- Inside the shell, run `make run` to start the backend on `:9000`.
- In a second shell of the container, run `cd web && npm ci && npm run dev -- --host` to start the frontend on `:5173`.

Run `make stop-dev-docker` to stop the container and `make rm-dev-docker` to completely remove it.

### Frontend tests

listmonk maintains a Playwright suite in `tests/` for end-to-end testing. It was written for the earlier server-rendered admin and does not match the React frontend yet.

# Production build
- `make dist` builds the Go binary with the SQL queries, the e-mail templates, and the language files embedded, as a single file, `listmonk`.
- `cd web && npm ci && npm run build` builds the frontend into `web/dist`. `web/Dockerfile` builds the same thing inside Docker and packs it with `web/nginx.conf` into an Nginx image.
