<a id="readme-top"></a>

<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo-light.png" />
    <img src="./docs/assets/logo-light.png" alt="EventAI" width="240" />
  </picture>
</h1>

<p><strong>One link. Full event hype.</strong></p>

<p>
  An AI-powered, full-stack event management and analytics platform built by
  <strong>Chingu Voyage 63 — Tier 3, Team 34</strong>.<br />
  Create events, manage guests and check-ins, track promotional channels, and draft outreach with AI.
</p>

<p>
  <a href="https://events-ai-client-2xahf73yka-uc.a.run.app/"><strong>Live Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="#deployment">Deployment</a>
  &nbsp;·&nbsp;
  <a href="#our-team">Team</a>
</p>

<p>
  <a href="https://events-ai-client-2xahf73yka-uc.a.run.app/">
    <img src="https://img.shields.io/badge/Live-Cloud%20Run-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white" alt="Live on Cloud Run" />
  </a>
  <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express 5" />
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 17" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

<br />

<!-- HERO PREVIEW: Replace with a high-res screenshot or short demo GIF of the app -->
<a href="https://events-ai-client-2xahf73yka-uc.a.run.app/">
  <img src="./docs/assets/hero-preview.png" alt="EventAI Dashboard Preview" width="900" />
</a>

</div>

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Event Creation & Shareable Links</h3>
      <p>Create, edit, and organize events with cover image uploads, location autocomplete powered by <strong>Geoapify</strong>, and instant shareable event pages.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Guest Invitations & RSVP</h3>
      <p>Invite attendees with personalized RSVP links delivered through <strong>Resend</strong>, track registration sources, and manage guest lists in real time.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Write with AI</h3>
      <p>Generate and refine customizable invitation email templates and promotional messaging using <strong>DeepSeek</strong> right inside the event workflow.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Check-In & Performance Insights</h3>
      <p>Monitor attendance vs. targets, prevent duplicate check-ins, track promotional attribution, and review event performance history.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>OAuth Sign-In & Demo Experience</h3>
      <p>Explore the platform seamlessly or sign in with <strong>GitHub</strong> and <strong>Google OAuth</strong>, with automatic sample events seeded in development.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Production-Ready Cloud Pipeline</h3>
      <p>Containerized full-stack architecture with automated <strong>GitHub Actions</strong> CI, Docker smoke tests, and continuous delivery to <strong>Google Cloud Run</strong>.</p>
    </td>
  </tr>
</table>

---

## Visual Tour

<div align="center">
  <table>
    <tr>
      <td align="center" valign="middle" width="56%">
        <img src="./docs/assets/screenshot-dashboard.png" alt="Organizer Dashboard" width="100%" /><br />
        <sub><strong>Organizer Dashboard</strong> — Track event stats, search, and manage upcoming &amp; completed events</sub>
      </td>
      <td align="center" valign="center" width="44%">
        <img src="./docs/assets/screenshot-guests.png" alt="Guests & Check-In" width="100%" /><br />
        <sub><strong>Guests &amp; Check-In</strong> — Manage attendees, RSVP statuses, and real-time check-in progress</sub>
      </td>
    </tr>
    <tr>
      <td align="center" valign="center" width="50%">
        <img src="./docs/assets/screenshot-email.png" alt="AI Email Templates" width="100%" /><br />
        <sub><strong>AI Email Templates</strong> — Draft customizable Markdown invitations with DeepSeek and live preview</sub>
      </td>
      <td align="center" valign="center" width="50%">
        <img src="./docs/assets/screenshot-create.png" alt="Create Event" width="240" /><br />
        <sub><strong>Create Event</strong> — Multi-step setup with cover uploads and Geoapify worldwide location autocomplete</sub>
      </td>
    </tr>
  </table>
</div>

---

## Architecture

```mermaid
flowchart LR
    User["Browser / Mobile Client"] -->|HTTPS| Client["client/\nReact 19 · Vite · Tailwind v4 · shadcn/ui\n(Nginx proxy in prod)"]
    Client -->|/api/*| Server["server/\nExpress 5 · TypeScript · Node 24"]
    Client -.->|Autocomplete| Geoapify["Geoapify API"]

    Server --> DB[("PostgreSQL 17\n(Docker / Cloud SQL)")]
    Server --> GCS["Google Cloud Storage\n(Event Images)"]
    Server --> DeepSeek["DeepSeek API\n(Write with AI, Event Insights)"]
    Server --> Resend["Resend API\n(Invitation Emails)"]
    Server --> OAuth["GitHub & Google\nOAuth 2.0"]
```

### Stack

- **`client/`** – React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui
- **`server/`** – Express 5, TypeScript, Node 24
- **Database** – PostgreSQL 17 (via Docker locally, Cloud SQL / hosted Postgres in production)
- **Integrations** – GitHub & Google OAuth, Geoapify, Resend, DeepSeek, Google Cloud Storage
- **Tooling & CI/CD** – Vitest, Testing Library, Supertest, ESLint, Prettier, Husky, GitHub Actions, Google Cloud Run

---

## Quick Start

### Prerequisites

- **Docker Desktop** (includes Docker Compose)
- **Node.js 24+** and `npm` (for your editor, lint, and type-checking on your machine)
- **macOS / Linux:** `make` (preinstalled on macOS and most Linux distros)
- **Windows:** [Git for Windows](https://git-scm.com/download/win), which also provides the shell the git hooks run under

### First-Time Setup

There are two ways to run the project, depending on your OS. Both give you hot reload and the same URLs.

| OS                | How it runs                                                                   | Command       |
| :---------------- | :---------------------------------------------------------------------------- | :------------ |
| **macOS / Linux** | Everything in Docker: client, server, and Postgres containers, source mounted | `make dev`    |
| **Windows**       | Postgres in Docker; client and server run natively with Node                  | `npm run dev` |

<details open>
<summary><strong>macOS / Linux Setup</strong></summary>

<br />

Install Docker Desktop and Node.js from their installers (or `brew install --cask docker` and `brew install node`). Start Docker Desktop before running `make dev`. Node is still needed on your machine even though the app runs in containers: your editor, lint, and the git hooks use it.

```bash
git clone [https://github.com/chingu-voyages/V63-tier3-team-34.git](https://github.com/chingu-voyages/V63-tier3-team-34.git)
cd V63-tier3-team-34
cp .env.example .env          # optional – every value has a default
make dev                      # installs dependencies and git hooks, then starts everything
```

</details>

<details>
<summary><strong>Windows Setup (Recommended Native Node + Docker Postgres)</strong></summary>

<br />

Install Docker Desktop, Node.js, and Git for Windows from their installers. WSL is not required; everything below works from PowerShell, cmd, or Git Bash.

```bash
git clone [https://github.com/chingu-voyages/V63-tier3-team-34.git](https://github.com/chingu-voyages/V63-tier3-team-34.git)
cd V63-tier3-team-34
npm install                   # installs root, client/ and server/ dependencies and the git hooks
npm run dev                   # starts Postgres in Docker, then the server and client natively
```

> [!NOTE]
> Running Node natively on Windows avoids Docker bind-mount file notification issues. The full Docker option below enables polling for the client. If server changes are not detected on Windows, run `docker compose -f docker-compose.yml -f docker-compose.dev.yml restart server` or use the native `npm run dev` workflow.

</details>

<details>
<summary><strong>Run Everything in Docker (Including Windows)</strong></summary>

<br />

Requires **Docker Compose 2.24.4+** for the `!reset` and `!override` tags ([Compose merge reference](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/)). Check with `docker compose version`; update Docker Desktop if needed.

Start Docker Desktop, then run `npm run dev:docker` from the project root. No host dependency install is needed: containers install dependencies at startup. Alternatively, run:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

- **Client home page:** `http://localhost:5173`
- **API health:** `http://localhost:3000/api/health`

Use `npm run docker:logs` to follow startup, and `npm run docker:down` to stop the stack while keeping database data. Initial startup downloads images and installs dependencies. Client file watching uses polling for Windows mounts. The development Compose file overrides the base file; pass both files in the order shown above. `npm run dev` remains available for running Node on the host with Postgres in Docker.

</details>

### What You Get

| Service      | URL / Connection                                                 |
| :----------- | :--------------------------------------------------------------- |
| **Client**   | `http://localhost:5173`                                          |
| **Server**   | `http://localhost:3000/api`                                      |
| **Postgres** | `localhost:5432` (user/pass/db: `postgres` / `postgres` / `app`) |

Edit files in `client/src` or `server/src` and the changes are picked up automatically. The client forwards `/api/*` requests to the server, so use relative URLs like `fetch('/api/health')` in frontend code.

---

## Development Workflow

### Everyday Commands

Run these from the repo root. `make` with no arguments lists every make target.

| Task                                   | macOS / Linux    | Windows                        |
| :------------------------------------- | :--------------- | :----------------------------- |
| Client + server + database, hot reload | `make dev`       | `npm run dev`                  |
| Server + database only                 | `make dev-be`    | `npm run dev:be`               |
| Client only (no API behind it)         | `make dev-fe`    | `npm run dev:fe`               |
| Database only                          | `make db`        | `npm run db`                   |
| Stop containers, keep database data    | `make down`      | `npm run down`                 |
| Stop and delete database               | `make clean`     | `docker compose down -v`       |
| Follow container logs                  | `make logs`      | `npm run db:logs`              |
| Lint client and server                 | `make lint`      | `npm run lint`                 |
| Type-check client and server           | `make typecheck` | `npm run typecheck`            |
| Run tests                              | `make test`      | `npm test`                     |
| Format everything with Prettier        | `make format`    | `npm run format`               |
| Build and run the production images    | `make up`        | `docker compose up --build -d` |

> [!TIP]
> Both paths share the same `package.json` scripts underneath, so `npm run ...` works on macOS too if you'd rather not use Docker for the apps.

<details>
<summary><strong>Installing Packages & Adding shadcn/ui Components</strong></summary>

<br />

#### Installing a Package

- **Windows (`npm run dev`):** Just run `npm install some-lib` inside `client/` or `server/`. The apps run natively, so there's nothing else to do.
- **macOS / Linux (`make dev`):** Dependencies live in two places: on your machine (so your editor, lint, and `tsc` see them) and inside the containers (what actually runs). They're kept separate on purpose so the Linux install in the container never clashes with the one on your machine.

```bash
cd server && npm install some-lib     # or cd client – installs on your machine
make sync-be                          # or make sync-fe – restarts that dev container, which re-installs
```

`make sync` does both. If you import the library before syncing, the container crashes with a `"module not found"` error until you run the sync. That's expected and harmless.

Teammates who pull your branch don't need to do anything: their next `make dev` or `npm install` installs from the updated lockfile.

#### Adding `shadcn/ui` Components

```bash
cd client && npx shadcn@latest add card input dialog
```

Components land in `client/src/components/ui/` and are imported as `@/components/ui/card` etc. On macOS / Linux, if the command pulls in new dependencies, run `make sync-fe` afterwards.

</details>

<details>
<summary><strong>Linting, Formatting & Git Hooks (ESLint, Prettier, Husky)</strong></summary>

<br />

- **Linting:** ESLint with `typescript-eslint` in both apps, configured in `client/eslint.config.js` and `server/eslint.config.js`. Run `npm run lint` / `npm run lint:fix`, or `make lint` for both.
- **Formatting:** Prettier, config in `.prettierrc` at the root. Run `npm run format`, or `make format` for everything.
- **Editor:** See **Editor setup (VS Code)** below.

A pre-commit hook (via Husky and `lint-staged`) runs on every commit:

1. `eslint --fix` on staged `.ts`/`.tsx` files: auto-fixable problems are fixed, anything else fails the commit.
2. `prettier --write` on staged code, CSS, JSON, Markdown, and YAML files.
3. The fixed files are re-staged, so what you commit is what the hook produced.

The hook is installed automatically by `make dev` / `make install` (macOS / Linux) or `npm install` at the root (Windows). If commits aren't being checked, run `npm install` from the root. To skip the hook once (don't make a habit of it): `git commit --no-verify`.

</details>

<details>
<summary><strong>Editor Setup (VS Code)</strong></summary>

<br />

The repo ships a `.vscode/` folder with recommended extensions and format-on-save already configured. When you open the project, VS Code shows a _"This workspace has extension recommendations"_ prompt. Click **Install All** and you're done.

If you missed the prompt, install them by hand. Open the Extensions view (`Cmd+Shift+X` on macOS, `Ctrl+Shift+X` on Windows/Linux), search for each and click **Install**:

| Extension                     | ID                          | What it does                                     |
| :---------------------------- | :-------------------------- | :----------------------------------------------- |
| **ESLint**                    | `dbaeumer.vscode-eslint`    | Shows ESLint errors inline as you type           |
| **Prettier - Code formatter** | `esbenp.prettier-vscode`    | Formats on save using the repo's `.prettierrc`   |
| **Tailwind CSS IntelliSense** | `bradlc.vscode-tailwindcss` | Autocomplete and hover docs for Tailwind classes |

Or from a terminal:

```bash
code --install-extension dbaeumer.vscode-eslint
code --install-extension esbenp.prettier-vscode
code --install-extension bradlc.vscode-tailwindcss
```

Format on save is turned on by `.vscode/settings.json`, which sets Prettier as the default formatter for TypeScript, JavaScript, JSON, CSS, Markdown, and YAML. It only applies while this repo is open, so it won't change how your other projects behave.

If saving a file doesn't format it, check that:

1. The Prettier extension is installed and enabled.
2. The root `npm install` has run (`make install` does this too), so the extension can find Prettier and the config.
3. Your user settings don't override `editor.defaultFormatter` for that language. Open the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`), run **Format Document With...**, and pick **Configure Default Formatter → Prettier**.

To format a file on demand without saving: `Shift+Option+F` on macOS, `Shift+Alt+F` on Windows/Linux.

</details>

---

## Environment Variables

Every core setting has sensible defaults so you can start coding immediately. Optional integrations activate automatically when their keys are provided:

| Feature                   | Variables                                  | Dev File / Prod File                   | Default When Unset                                      |
| :------------------------ | :----------------------------------------- | :------------------------------------- | :------------------------------------------------------ |
| **Core / Ports / DB**     | `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`    | `server/.env` (Win) or `.env` (Docker) | Works out of the box                                    |
| **GitHub OAuth**          | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `server/.env` / root `.env`            | App runs; login returns `?authError=not_configured`     |
| **Google OAuth**          | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `server/.env` / root `.env`            | App runs; Google provider disabled                      |
| **Location Autocomplete** | `VITE_GEOAPIFY_API_KEY`                    | `client/.env` / root `.env`            | App runs; location suggestions stay empty               |
| **Invitation Emails**     | `RESEND_API_KEY`, `MAIL_FROM`              | `server/.env` / root `.env`            | Link logged on server & copyable from guest list        |
| **AI Writing & Insights** | `DEEPSEEK_API_KEY`                         | `server/.env` / root `.env`            | "Write with AI" button hidden; insights refused         |
| **Event Images**          | `GCS_BUCKET`, `UPLOADS_DIR`                | `server/.env` / root `.env`            | Stored locally in `server/uploads` (`/api/uploads/...`) |
| **Sample Data**           | `SEED_SAMPLE_DATA`                         | `server/.env` / root `.env`            | On in dev (20 sample events), off in prod               |

<details>
<summary><strong>View Full Environment Variable Notes</strong></summary>

<br />

- **macOS / Linux (`make`) and production images:** Docker reads the root `.env`; copy `.env.example` to change ports or database credentials. Every value has a default.
- **Windows (`npm run dev`):** The natively running server reads `server/.env`; copy `server/.env.example` to change `PORT`, `CLIENT_ORIGIN` (allowed CORS origin), or `DATABASE_URL`. Defaults work out of the box.
- **Login with GitHub:** Needs `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Put them in `server/.env` for development (`make dev` and `npm run dev` both read it) or in the root `.env` for the production images (`make up`). The comments in `server/.env.example` say where to create the OAuth app and which callback URL to register. Restart the server after changing them. Without them everything else still runs; only the login button fails (`?authError=not_configured`).
- **Login with Google:** Needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, in the same files as the GitHub values. `server/.env.example` says where to create the OAuth client and which redirect URI to add. The app only asks Google for the basic sign-in scopes (`openid`, `email`, `profile`), which need no verification of the app by Google. Each provider is switched on by its own pair of values.
- **Location autocomplete:** The event form needs `VITE_GEOAPIFY_API_KEY` (a Geoapify key). Put it in `client/.env` for development (copy `client/.env.example`; Vite does not read `server/.env`) or in the root `.env` for the production images, which bake it in when they build. Without it everything else still runs; only the location suggestions stay empty.
- **Invitation emails:** Inviting a guest emails them a personal link to answer the invitation, through Resend. That needs `RESEND_API_KEY` and `MAIL_FROM`, in the same files as the GitHub values; `server/.env.example` says where they come from. Without them, which is the default, nothing is emailed: the guest is still invited, the server's log has their link, and the host can copy it from the event's guest list.
- **Writing with AI:** The **"Write with AI"** button of an email template asks DeepSeek to write the message, and **"Generate AI Insights"** on an event's Analytics tab asks it to analyze the event. Both need `DEEPSEEK_API_KEY`, in the same files as the GitHub values. Without it, which is the default, the button is not shown, asking for insights shows an error, and everything else works. For insights the event's details, guest statuses and registrations go to DeepSeek, without names, email addresses or phone numbers.
- **Event images:** An image a user uploads for an event is stored by the server, and the event keeps its address. With `GCS_BUCKET` set, the images go to that Google Cloud Storage bucket, which is what the deploy does (see [Deployment](#deployment)). Without it, which is the default everywhere else, they are files in `server/uploads` (`UPLOADS_DIR`) that the server serves itself at `/api/uploads/...`. That folder is not in git, and inside the production images (`make up`) it lasts only as long as the container.
- **Sample data:** In development the server gives every user without events 20 sample events, at startup and at login. `SEED_SAMPLE_DATA=false` switches that off and `SEED_SAMPLE_DATA=true` switches it on for the production images; it goes in the same files as the GitHub values. See _"Sample data"_ in `server/AGENTS.md`.

</details>

---

## Tests & CI

Tests use **Vitest** in both apps. Files are named `*.test.ts` / `*.test.tsx` and live next to the code they test. Run `npm test` in `client/` or `server/` (or `npm run test:watch` while developing), or `npm test` / `make test` at the root for both.

- **Client:** Testing Library with `jsdom`. See `client/src/App.test.tsx` for the pattern.
- **Server:** Supertest against the Express app without starting a listener. See `server/src/app.test.ts`.

**GitHub Actions** runs on every push to `main` or `development` and every pull request (`.github/workflows/ci.yml`):

1. **Lint, typecheck, test, build:** `format:check`, `lint`, `typecheck`, `test`, and `build` for both apps.
2. **Docker build + smoke test:** Builds both production images, starts the full compose stack, and checks that the client page and the API health endpoint respond.

Both jobs must pass before merging.

---

## Deployment

The same GitHub Actions workflow ends with a **Deploy to Cloud Run** job. It runs after a push (a merge) to `main` or `development`, once the two CI jobs pass, and never on pull requests.

There is one production stack—the Cloud Run services `<APP_NAME>-server` and `<APP_NAME>-client`—and both branches deploy to it: whichever was merged last is what is live. The job builds both images, pushes them to Artifact Registry, deploys the server and then the client (`nginx` serves the app and proxies `/api` to the server), and finishes with the same smoke test as CI against the live URL. Users open the client service's URL.

<details>
<summary><strong>Google Cloud Project Setup & Secret Manager Reference</strong></summary>

<br />

Its settings are in the `env:` block at the top of `ci.yml`; none of them is a secret. Putting a placeholder that contains `your-` in any of them switches the deploy off. It deploys to the Google Cloud project `events-ai-517217`, which was set up once as follows (repeat this to move to another project):

1. A project with billing, and the **Cloud Run**, **Artifact Registry**, **Secret Manager**, **Cloud Storage**, and (if used) **Cloud SQL** APIs enabled.
2. A Docker repository in Artifact Registry (`GCP_ARTIFACT_REPO`).
3. A Postgres database: Cloud SQL (`GCP_CLOUD_SQL_INSTANCE`) or any hosted Postgres.
4. A Cloud Storage bucket for the event images that users upload (`GCP_UPLOADS_BUCKET`). Browsers load the images straight from the bucket, so everyone may read its objects, and the server writes and deletes them as the Cloud Run runtime service account:

   ```bash
   BUCKET=gs://events-ai-517217-uploads
   RUNTIME_SA="$(gcloud projects describe events-ai-517217 --format 'value(projectNumber)')-compute@developer.gserviceaccount.com"

   gcloud storage buckets create "$BUCKET" --project events-ai-517217 --location us-central1 --uniform-bucket-level-access
   # Anyone can open an image by its address, but not list what is in the bucket.
   gcloud storage buckets add-iam-policy-binding "$BUCKET" --member allUsers --role roles/storage.legacyObjectReader
   gcloud storage buckets add-iam-policy-binding "$BUCKET" --member "serviceAccount:$RUNTIME_SA" --role roles/storage.objectUser
   ```

   > [!IMPORTANT]
   > Without the bucket the deploy still succeeds, but uploading an image fails with a `500`.

5. A deploy service account (`GCP_DEPLOY_SERVICE_ACCOUNT`) that this repository may use through Workload Identity Federation (`GCP_WORKLOAD_IDENTITY_PROVIDER`). It needs **Cloud Run Admin**, **Artifact Registry Writer**, **Service Account User** on the runtime service account, and **Secret Manager Secret Accessor** on the Geoapify secret.
6. These secrets in Secret Manager:

   | Secret                            | Value                                                                                                  |
   | :-------------------------------- | :----------------------------------------------------------------------------------------------------- |
   | `<APP_NAME>-database-url`         | `DATABASE_URL`. For Cloud SQL: `postgresql://USER:PASSWORD@/DB?host=/cloudsql/PROJECT:REGION:INSTANCE` |
   | `<APP_NAME>-github-client-id`     | `GITHUB_CLIENT_ID` of a GitHub OAuth app for production (not the one used on localhost)                |
   | `<APP_NAME>-github-client-secret` | `GITHUB_CLIENT_SECRET` of the same app                                                                 |
   | `<APP_NAME>-google-client-id`     | `GOOGLE_CLIENT_ID` of a Google OAuth client (type "Web application")                                   |
   | `<APP_NAME>-google-client-secret` | `GOOGLE_CLIENT_SECRET` of the same client                                                              |
   | `<APP_NAME>-resend-api-key`       | `RESEND_API_KEY`: an API key of the Resend account in which the domain of `MAIL_FROM` is verified      |
   | `<APP_NAME>-deepseek-api-key`     | `DEEPSEEK_API_KEY`: a DeepSeek API key, for "Write with AI" and the AI insights of an event            |
   | `<APP_NAME>-geoapify-api-key`     | `VITE_GEOAPIFY_API_KEY`                                                                                |

   The Cloud Run runtime service account (the project's default compute service account) needs **Secret Manager Secret Accessor** on all but the last, and **Cloud SQL Client** when Cloud SQL is used. All of them have to exist, or the server deploy fails.

7. For the invitation emails: a domain verified at `resend.com/domains` (Resend lists the DNS records to add at the domain's registrar), and `MAIL_FROM` at the top of `ci.yml` set to an address on it. It is a bare address such as `invites@example.com`, because the deploy passes it in a comma-separated list.
8. After the first deploy, register `<client URL>/api/auth/github/callback` as the callback URL of the production GitHub OAuth app, and add `<client URL>/api/auth/google/callback` to the authorized redirect URIs of the Google OAuth client. The job sets the server's `CLIENT_ORIGIN` to the client URL itself.

</details>

---

## Our Team

Built collaboratively by **Chingu Voyage 63 — Tier 3, Team 34**.

<div align="center">
  <p>
    <img src="./docs/assets/team-banner.png" alt="EventAI — Chingu Voyage 63 Tier 3 Team 34" width="890" />
  </p>
  <table>
    <tr>
      <td align="center" width="33%">
        <a href="https://github.com/Apai-23">
          <img src="https://github.com/Apai-23.png?size=96" width="84" alt="Francisco (Apai)" /><br />
          <strong>Francisco Arce</strong>
        </a><br />
        <sub>Agile Leader · PO / Scrum Master</sub><br />
        <a href="https://github.com/Apai-23">GitHub</a> · <a href="https://www.linkedin.com/in/francisco-arce-aguilar">LinkedIn</a>
      </td>
      <td align="center" width="33%">
        <a href="https://github.com/kayoMichael">
          <img src="https://github.com/kayoMichael.png?size=96" width="84" alt="Michael Li" /><br />
          <strong>Michael Li</strong>
        </a><br />
        <sub>Full-Stack Developer</sub><br />
        <a href="https://github.com/kayoMichael">GitHub</a> · <a href="https://www.linkedin.com/in/michael-li-72115222b/">LinkedIn</a>
      </td>
      <td align="center" width="33%">
        <a href="https://github.com/matthewneie">
          <img src="https://github.com/matthewneie.png?size=96" width="84" alt="Matthew Neie" /><br />
          <strong>Matthew Neie</strong>
        </a><br />
        <sub>Full-Stack Developer</sub><br />
        <a href="https://github.com/matthewneie">GitHub</a> · <a href="https://www.linkedin.com/in/matthew-neie/">LinkedIn</a>
      </td>
    </tr>
  </table>
</div>

---

<p align="center">
  Built with ❤️ during <a href="https://www.chingu.io/">Chingu Voyage 63</a>
  &nbsp;·&nbsp;
  <a href="#readme-top">Back to top ↑</a>
</p>
