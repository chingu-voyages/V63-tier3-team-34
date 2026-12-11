# V63 Tier 3 Team 34

Full-stack app built by a Chingu Voyage team.

**Stack**

- `client/` – React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui
- `server/` – Express 5, TypeScript, Node 24
- PostgreSQL 17 (via Docker)

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (includes Docker Compose)
- [Node.js](https://nodejs.org/) 24+ and npm (for your editor, lint and type-checking on your machine)
- macOS / Linux: `make` (preinstalled on macOS and most Linux distros)
- Windows: [Git for Windows](https://git-scm.com/download/win), which also provides the shell the git hooks run under

## First-time setup

There are two ways to run the project, depending on your OS. Both give you hot reload and the same URLs.

| OS            | How it runs                                                                  | Command       |
| ------------- | ---------------------------------------------------------------------------- | ------------- |
| macOS / Linux | Everything in Docker: client, server and Postgres containers, source mounted | `make dev`    |
| Windows       | Postgres in Docker; client and server run natively with Node                 | `npm run dev` |

### macOS / Linux

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Node.js](https://nodejs.org/) from their installers (or `brew install --cask docker` and `brew install node`). Start Docker Desktop before running `make dev`. Node is still needed on your machine even though the app runs in containers: your editor, lint and the git hooks use it.

```bash
git clone https://github.com/chingu-voyages/V63-tier3-team-34.git
cd V63-tier3-team-34
cp .env.example .env          # optional – every value has a default
make dev                      # installs dependencies and git hooks, then starts everything
```

### Windows

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), [Node.js](https://nodejs.org/) and [Git for Windows](https://git-scm.com/download/win) from their installers. WSL is **not** required; everything below works from PowerShell, cmd or Git Bash.

```bash
git clone https://github.com/chingu-voyages/V63-tier3-team-34.git
cd V63-tier3-team-34
npm install                   # installs root, client/ and server/ dependencies and the git hooks
npm run dev                   # starts Postgres in Docker, then the server and client natively
```

Running Node natively on Windows avoids Docker bind-mount file notification issues. The full Docker option below enables polling for the client. If server changes are not detected on Windows, run `docker compose -f docker-compose.yml -f docker-compose.dev.yml restart server` or use the native `npm run dev` workflow.

### Run everything in Docker (including Windows)

Requires Docker Compose 2.24.4+ for the `!reset` and `!override` tags
([Compose merge reference](https://docs.docker.com/reference/compose-file/merge/)).
Check with `docker compose version`; update Docker Desktop if needed.

Start Docker Desktop, then run `npm run dev:docker` from the project root.
No host dependency install is needed: containers install dependencies at startup.
Alternatively, run `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d`.

- Client home page: http://localhost:5173
- API health: http://localhost:3000/api/health

Use `npm run docker:logs` to follow startup, and `npm run docker:down` to
stop the stack while keeping database data. Initial startup downloads images
and installs dependencies. Client file watching uses polling for Windows mounts.
The development Compose file overrides the base file; pass both files in the order shown above.
`npm run dev` remains available for running Node on the host with Postgres in Docker.

### What you get

| Service  | URL                                                            |
| -------- | -------------------------------------------------------------- |
| Client   | http://localhost:5173                                          |
| Server   | http://localhost:3000/api                                      |
| Postgres | localhost:5432 (user/pass/db: `postgres` / `postgres` / `app`) |

Edit files in `client/src` or `server/src` and the changes are picked up automatically. The client forwards `/api/*` requests to the server, so use relative URLs like `fetch('/api/health')` in frontend code.

## Installing a package

**Windows (`npm run dev`):** just `npm install some-lib` inside `client/` or `server/`. The apps run natively, so there's nothing else to do.

**macOS / Linux (`make dev`):** dependencies live in two places: on your machine (so your editor, lint and `tsc` see them) and inside the containers (what actually runs). They're kept separate on purpose so the Linux install in the container never clashes with the one on your machine.

```bash
cd server && npm install some-lib     # or cd client – installs on your machine
make sync-be                          # or make sync-fe – restarts that dev container, which re-installs
```

`make sync` does both. If you import the library before syncing, the container crashes with a "module not found" error until you run the sync. That's expected and harmless.

Teammates who pull your branch don't need to do anything: their next `make dev` or `npm install` installs from the updated lockfile.

### Adding shadcn/ui components

```bash
cd client && npx shadcn@latest add card input dialog
```

Components land in `client/src/components/ui/` and are imported as `@/components/ui/card` etc. On macOS / Linux, if the command pulls in new dependencies, run `make sync-fe` afterwards.

## Linting, formatting and git hooks

- **Linting:** [ESLint](https://eslint.org) with [typescript-eslint](https://typescript-eslint.io) in both apps, configured in `client/eslint.config.js` and `server/eslint.config.js`. `npm run lint` / `npm run lint:fix`, or `make lint` for both.
- **Formatting:** [Prettier](https://prettier.io), config in [.prettierrc](./.prettierrc) at the root. `npm run format`, or `make format` for everything.
- **Editor:** see [Editor setup](#editor-setup-vs-code) below.

A pre-commit hook (via [Husky](https://typicode.github.io/husky) and [lint-staged](https://github.com/lint-staged/lint-staged)) runs on every commit:

1. `eslint --fix` on staged `.ts`/`.tsx` files: auto-fixable problems are fixed, anything else fails the commit.
2. `prettier --write` on staged code, CSS, JSON, Markdown and YAML files.
3. The fixed files are re-staged, so what you commit is what the hook produced.

The hook is installed automatically by `make dev` / `make install` (macOS / Linux) or `npm install` at the root (Windows). If commits aren't being checked, run `npm install` from the root. To skip the hook once (don't make a habit of it): `git commit --no-verify`.

### Editor setup (VS Code)

The repo ships a `.vscode/` folder with recommended extensions and format-on-save already configured. When you open the project, VS Code shows a **"This workspace has extension recommendations"** prompt. Click **Install All** and you're done.

If you missed the prompt, install them by hand. Open the Extensions view (`Cmd+Shift+X` on macOS, `Ctrl+Shift+X` on Windows/Linux), search for each and click Install:

| Extension                 | ID                          | What it does                                     |
| ------------------------- | --------------------------- | ------------------------------------------------ |
| ESLint                    | `dbaeumer.vscode-eslint`    | Shows ESLint errors inline as you type           |
| Prettier - Code formatter | `esbenp.prettier-vscode`    | Formats on save using the repo's `.prettierrc`   |
| Tailwind CSS IntelliSense | `bradlc.vscode-tailwindcss` | Autocomplete and hover docs for Tailwind classes |

Or from a terminal:

```bash
code --install-extension dbaeumer.vscode-eslint
code --install-extension esbenp.prettier-vscode
code --install-extension bradlc.vscode-tailwindcss
```

**Format on save** is turned on by `.vscode/settings.json`, which sets Prettier as the default formatter for TypeScript, JavaScript, JSON, CSS, Markdown and YAML. It only applies while this repo is open, so it won't change how your other projects behave.

If saving a file doesn't format it, check that:

1. The Prettier extension is installed and enabled.
2. The root `npm install` has run (`make install` does this too), so the extension can find Prettier and the config.
3. Your user settings don't override `editor.defaultFormatter` for that language. Open the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`), run **Format Document With...**, and pick **Configure Default Formatter** → Prettier.

To format a file on demand without saving: `Shift+Option+F` on macOS, `Shift+Alt+F` on Windows/Linux.

## Everyday commands

Run these from the repo root. `make` with no arguments lists every make target.

| Task                                   | macOS / Linux    | Windows                        |
| -------------------------------------- | ---------------- | ------------------------------ |
| Client + server + database, hot reload | `make dev`       | `npm run dev`                  |
| Server + database only                 | `make dev-be`    | `npm run dev:be`               |
| Client only (no API behind it)         | `make dev-fe`    | `npm run dev:fe`               |
| Database only                          | `make db`        | `npm run db`                   |
| Stop containers, keep database data    | `make down`      | `npm run down`                 |
| Stop and delete database data          | `make clean`     | `docker compose down -v`       |
| Follow container logs                  | `make logs`      | `npm run db:logs`              |
| Lint client and server                 | `make lint`      | `npm run lint`                 |
| Type-check client and server           | `make typecheck` | `npm run typecheck`            |
| Run tests                              | `make test`      | `npm test`                     |
| Format everything with Prettier        | `make format`    | `npm run format`               |
| Build and run the production images    | `make up`        | `docker compose up --build -d` |

Both paths share the same `package.json` scripts underneath, so `npm run ...` works on macOS too if you'd rather not use Docker for the apps.

## Tests and CI

Tests use [Vitest](https://vitest.dev) in both apps. Files are named `*.test.ts` / `*.test.tsx` and live next to the code they test. Run `npm test` in `client/` or `server/` (or `npm run test:watch` while developing), or `npm test` / `make test` at the root for both.

- **Client:** [Testing Library](https://testing-library.com/docs/react-testing-library/intro) with jsdom. See `client/src/App.test.tsx` for the pattern.
- **Server:** [Supertest](https://github.com/ladjs/supertest) against the Express app without starting a listener. See `server/src/app.test.ts`.

GitHub Actions runs on every push to `main` or `development` and every pull request ([.github/workflows/ci.yml](./.github/workflows/ci.yml)):

1. **Lint, typecheck, test, build**: `format:check`, `lint`, `typecheck`, `test` and `build` for both apps.
2. **Docker build + smoke test**: builds both production images, starts the full compose stack, and checks that the client page and the API health endpoint respond.

Both jobs must pass before merging.

## Deployment

The same workflow ends with a **Deploy to Cloud Run** job. It runs after a push (a merge) to `main` or `development`, once the two CI jobs pass, and never on pull requests.

There is one production stack, the Cloud Run services `<APP_NAME>-server` and `<APP_NAME>-client`, and both branches deploy to it: whichever was merged last is what is live.

The job builds both images, pushes them to Artifact Registry, deploys the server and then the client (nginx serves the app and proxies `/api` to the server), and finishes with the same smoke test as CI against the live URL. Users open the client service's URL.

Its settings are in the `env:` block at the top of [ci.yml](./.github/workflows/ci.yml); none of them is a secret. Putting a placeholder that contains `your-` in any of them switches the deploy off. It deploys to the Google Cloud project `events-ai-517217`, which was set up once as follows (repeat this to move to another project):

1. A project with billing, and the Cloud Run, Artifact Registry, Secret Manager, Cloud Storage and (if used) Cloud SQL APIs enabled.
2. A Docker repository in Artifact Registry (`GCP_ARTIFACT_REPO`).
3. A Postgres database: Cloud SQL (`GCP_CLOUD_SQL_INSTANCE`) or any hosted Postgres.
4. A Cloud Storage bucket for the event images that users upload (`GCP_UPLOADS_BUCKET`). Browsers load the images straight from the bucket, so everyone may read its objects, and the server writes and deletes them as the Cloud Run runtime service account:

   ```sh
   BUCKET=gs://events-ai-517217-uploads
   RUNTIME_SA="$(gcloud projects describe events-ai-517217 --format 'value(projectNumber)')-compute@developer.gserviceaccount.com"

   gcloud storage buckets create "$BUCKET" --project events-ai-517217 --location us-central1 --uniform-bucket-level-access
   # Anyone can open an image by its address, but not list what is in the bucket.
   gcloud storage buckets add-iam-policy-binding "$BUCKET" --member allUsers --role roles/storage.legacyObjectReader
   gcloud storage buckets add-iam-policy-binding "$BUCKET" --member "serviceAccount:$RUNTIME_SA" --role roles/storage.objectUser
   ```

   Without the bucket the deploy still succeeds, but uploading an image fails with a `500`.

5. A deploy service account (`GCP_DEPLOY_SERVICE_ACCOUNT`) that this repository may use through Workload Identity Federation (`GCP_WORKLOAD_IDENTITY_PROVIDER`). It needs Cloud Run Admin, Artifact Registry Writer, Service Account User on the runtime service account, and Secret Manager Secret Accessor on the Geoapify secret.
6. These secrets in Secret Manager:

   | Secret                            | Value                                                                                                  |
   | --------------------------------- | ------------------------------------------------------------------------------------------------------ |
   | `<APP_NAME>-database-url`         | `DATABASE_URL`. For Cloud SQL: `postgresql://USER:PASSWORD@/DB?host=/cloudsql/PROJECT:REGION:INSTANCE` |
   | `<APP_NAME>-github-client-id`     | `GITHUB_CLIENT_ID` of a GitHub OAuth app for production (not the one used on localhost)                |
   | `<APP_NAME>-github-client-secret` | `GITHUB_CLIENT_SECRET` of the same app                                                                 |
   | `<APP_NAME>-google-client-id`     | `GOOGLE_CLIENT_ID` of a Google OAuth client (type "Web application")                                   |
   | `<APP_NAME>-google-client-secret` | `GOOGLE_CLIENT_SECRET` of the same client                                                              |
   | `<APP_NAME>-resend-api-key`       | `RESEND_API_KEY`: an API key of the Resend account in which the domain of `MAIL_FROM` is verified      |
   | `<APP_NAME>-deepseek-api-key`     | `DEEPSEEK_API_KEY`: a DeepSeek API key, for the "Write with AI" button of the email templates          |
   | `<APP_NAME>-geoapify-api-key`     | `VITE_GEOAPIFY_API_KEY`                                                                                |

   The Cloud Run runtime service account (the project's default compute service account) needs Secret Manager Secret Accessor on all but the last, and Cloud SQL Client when Cloud SQL is used. All of them have to exist, or the server deploy fails.

7. For the invitation emails: a domain verified at [resend.com/domains](https://resend.com/domains) (Resend lists the DNS records to add at the domain's registrar), and `MAIL_FROM` at the top of ci.yml set to an address on it. It is a bare address such as `invites@example.com`, because the deploy passes it in a comma-separated list.
8. After the first deploy, register `<client URL>/api/auth/github/callback` as the callback URL of the production GitHub OAuth app, and add `<client URL>/api/auth/google/callback` to the authorized redirect URIs of the Google OAuth client. The job sets the server's `CLIENT_ORIGIN` to the client URL itself.

## Environment variables

- **macOS / Linux (`make`) and production images:** Docker reads the root `.env`; copy [.env.example](./.env.example) to change ports or database credentials. Every value has a default.
- **Windows (`npm run dev`):** the natively running server reads `server/.env`; copy `server/.env.example` to change `PORT`, `CLIENT_ORIGIN` (allowed CORS origin) or `DATABASE_URL`. Defaults work out of the box.
- **Login with GitHub:** needs `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Put them in `server/.env` for development (`make dev` and `npm run dev` both read it) or in the root `.env` for the production images (`make up`). The comments in [server/.env.example](./server/.env.example) say where to create the OAuth app and which callback URL to register. Restart the server after changing them. Without them everything else still runs; only the login button fails (`?authError=not_configured`).
- **Login with Google:** needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, in the same files as the GitHub values. [server/.env.example](./server/.env.example) says where to create the OAuth client and which redirect URI to add. The app only asks Google for the basic sign-in scopes (`openid`, `email`, `profile`), which need no verification of the app by Google. Each provider is switched on by its own pair of values.
- **Location autocomplete:** the event form needs `VITE_GEOAPIFY_API_KEY` (a [Geoapify](https://www.geoapify.com) key). Put it in `client/.env` for development (copy [client/.env.example](./client/.env.example); Vite does not read `server/.env`) or in the root `.env` for the production images, which bake it in when they build. Without it everything else still runs; only the location suggestions stay empty.
- **Invitation emails:** inviting a guest emails them a personal link to answer the invitation, through [Resend](https://resend.com). That needs `RESEND_API_KEY` and `MAIL_FROM`, in the same files as the GitHub values; [server/.env.example](./server/.env.example) says where they come from. Without them, which is the default, nothing is emailed: the guest is still invited, the server's log has their link, and the host can copy it from the event's guest list.
- **Writing with AI:** the "Write with AI" button of an email template asks [DeepSeek](https://platform.deepseek.com) to write the message. That needs `DEEPSEEK_API_KEY`, in the same files as the GitHub values. Without it, which is the default, the button is not shown and everything else works.
- **Event images:** an image a user uploads for an event is stored by the server, and the event keeps its address. With `GCS_BUCKET` set, the images go to that Google Cloud Storage bucket, which is what the deploy does (see "Deployment"). Without it, which is the default everywhere else, they are files in `server/uploads` (`UPLOADS_DIR`) that the server serves itself at `/api/uploads/...`. That folder is not in git, and inside the production images (`make up`) it lasts only as long as the container.
- **Sample data:** in development the server gives every user without events 20 sample events, at startup and at login. `SEED_SAMPLE_DATA=false` switches that off and `SEED_SAMPLE_DATA=true` switches it on for the production images; it goes in the same files as the GitHub values. See "Sample data" in [server/AGENTS.md](./server/AGENTS.md).

## Our Team

Everyone on your team should add their name along with a link to their GitHub
& optionally their LinkedIn profiles below. Do this in Sprint #1 to validate
your repo access and to practice PR'ing with your team _before_ you start
coding!

- Michael Li: [GitHub](https://github.com/kayoMichael) / [LinkedIn](https://www.linkedin.com/in/michael-li-72115222b/)
- Vandna Kapoor: [GitHub](https://github.com/vandnakapoor19) / [LinkedIn](https://www.linkedin.com/in/vandnakapoor/)

  ...

- Teammate name #n: [GitHub](https://github.com/ghaccountname) / [LinkedIn](https://linkedin.com/in/liaccountname)
