# Private Chat

A realtime chat app: a **NestJS 12** API (Postgres + Prisma 7, socket.io) and a **React 19** client (Vite 8, TanStack Router + Query, shadcn/ui, Tailwind 4), in one pnpm monorepo.

```
.
├── apps/
│   ├── api/                 NestJS 12 (ESM): REST + socket.io gateway
│   │   ├── prisma/          schema.prisma, migrations/, seed.ts
│   │   └── src/
│   │       ├── common/      guards, decorators, mappers, cursor pagination, socket adapter
│   │       ├── config/      env schema (zod, validated at boot)
│   │       ├── prisma/      PrismaService (driver adapter: @prisma/adapter-pg)
│   │       └── modules/     auth · users · conversations · messages · chat (gateway) · realtime · health
│   └── web/                 React 19 + Vite 8
│       └── src/
│           ├── components/  shadcn/ui (Base UI) + shared components
│           ├── features/    auth/, chat/ (queries, socket hook, UI)
│           ├── lib/         api client (auto refresh), socket singleton, query client
│           ├── routes/      file-based TanStack Router routes
│           └── stores/      zustand (auth session, realtime presence/typing)
└── packages/
    └── shared/              zod schemas + DTO types + typed socket events, used by both apps
```

## Quick start

Requirements: **Node 24+**, and **pnpm 12** via `corepack enable` (or `npm i -g pnpm`). You also need a Postgres 14+ database. See [Database setup](#database-setup) below; installing Postgres yourself is optional.

```bash
pnpm install

# 1. Database: pick one option from "Database setup" below
pnpm db:up                                    # Option A (Docker). Skip for B and C.

# 2. Env files (already created locally; copy them on a fresh clone)
cp apps/api/.env.example apps/api/.env       # set JWT_ACCESS_SECRET!
cp apps/web/.env.example apps/web/.env

# 3. Schema + fake data
pnpm db:migrate                               # applies prisma/migrations
pnpm db:seed                                  # or: pnpm db:seed -- --users 50 --messages 200

# 4. Run everything (shared in watch mode, api on :3000, web on :5173)
pnpm dev
```

Open http://localhost:5173 and sign in as **`demo` / `password123`**. Every seeded user has that same password.

## Database setup

The API only needs to reach a Postgres database through `DATABASE_URL` in `apps/api/.env`. Pick one option.

### Option A: Docker (nothing to install except Docker Desktop)

```bash
pnpm db:up      # Postgres 18 in a container, on host port 5433
pnpm db:down    # stop it (your data is kept in a Docker volume)
```

The default `.env` already points at port **5433**, so nothing else needs changing. It uses 5433 rather than 5432 so it doesn't clash with a Postgres installed directly on your machine.

### Option B: A Postgres installed on your machine (e.g. PostgreSQL 16 for Windows)

1. Open **pgAdmin** and register your server (**Object → Register → Server**):
   - **General → Name:** anything, e.g. `Local`. This field is required.
   - **Connection:** host `localhost`, port `5432`, maintenance database `postgres`, username `postgres`.
   - **Password:** the one you chose when you installed PostgreSQL. This project doesn't set it.
2. Expand **Servers → Local**, right-click **Databases** and choose **Query Tool**. Run this with **F5**:
   ```sql
   CREATE USER chat WITH PASSWORD 'chat' CREATEDB;  -- CREATEDB lets Prisma create its temporary "shadow" database
   CREATE DATABASE chat OWNER chat;
   ```
3. In `apps/api/.env`, use port **5432**:
   ```
   DATABASE_URL=postgresql://chat:chat@localhost:5432/chat?schema=public
   ```

**Forgot the `postgres` password?**

1. Open `C:\Program Files\PostgreSQL\16\data\pg_hba.conf` in an editor run as Administrator.
2. On the `127.0.0.1/32` and `::1/128` lines, change `scram-sha-256` to `trust`.
3. Restart the service: Win+R → `services.msc` → **postgresql-x64-16** → **Restart**.
4. Connect with any password and run `ALTER USER postgres PASSWORD 'new-password';`
5. **Change `trust` back to `scram-sha-256`** and restart the service again. Leaving `trust` lets anyone on the machine log in without a password.

### Option C: A hosted database

Create a free database on Neon, Supabase or Prisma Postgres and paste its connection string into `DATABASE_URL`. Nothing runs locally.

### Troubleshooting

| Error                                                   | Meaning / fix                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `P1001: Can't reach database server`                    | Postgres isn't running, or the host/port in `DATABASE_URL` is wrong.                  |
| `password authentication failed for user "chat"`        | The user or password in `DATABASE_URL` doesn't match. Re-run step 2 of Option B.      |
| `database "chat" does not exist`                        | The `CREATE DATABASE` step was skipped.                                               |
| `permission denied to create database` (during migrate) | The user is missing `CREATEDB`: `ALTER USER chat CREATEDB;`                           |
| `pnpm` is not recognized                                | Run `corepack enable` once in a terminal opened as Administrator, or `npm i -g pnpm`. |

A longer guide with more tips (`psql` commands, backups, useful queries) is in [docs/postgres-tips-and-tricks.pdf](docs/postgres-tips-and-tricks.pdf).

## Scripts (root)

For a full explanation of every script, how to add dependencies, the linter comparison and what each root file does, see [docs/monorepo.md](docs/monorepo.md) ([Tiếng Việt](docs/monorepo.vi.md)). To build a project like this yourself, see [docs/setup-from-scratch.md](docs/setup-from-scratch.md) ([Tiếng Việt](docs/setup-from-scratch.vi.md)).

| Script                                      | What it does                                              |
| ------------------------------------------- | --------------------------------------------------------- |
| `pnpm dev`                                  | build `@chat/shared`, then run all packages in watch mode |
| `pnpm build`                                | production builds for all packages                        |
| `pnpm typecheck`                            | `tsc` in every package                                    |
| `pnpm lint` / `pnpm lint:fix`               | Oxlint, type-aware                                        |
| `pnpm format` / `pnpm format:check`         | Prettier (+ Tailwind class sorting)                       |
| `pnpm test`                                 | Vitest in every package                                   |
| `pnpm db:migrate` / `db:seed` / `db:studio` | Prisma (runs inside `apps/api`)                           |

Create a migration after editing `schema.prisma`: `pnpm --filter @chat/api exec prisma migrate dev --name <change>`.

## Design notes

**Auth.** Access token: a short-lived (15m) JWT, kept **in memory only** on the client and sent as `Authorization: Bearer`. Refresh token: a random 48-byte value set as an `httpOnly`, `SameSite=Lax` cookie scoped to `/api/auth`. Only its SHA-256 hash is stored, one `Session` row per token. Each refresh **rotates** the token. Presenting an already-rotated token revokes every session of that user (reuse detection). On a 401 the client refreshes once and retries, sharing a single in-flight refresh. Every route requires auth unless it is marked `@Public()`.

**Validation.** One set of zod schemas in `packages/shared` drives the API (Nest 12's built-in `StandardSchemaValidationPipe` via `@Body({ schema })`), the forms (react-hook-form + `zodResolver`), and env validation.

**Realtime.** socket.io authenticates in `server.use()` middleware, so no event runs before the user is known. Each socket joins `user:<id>` plus one `conversation:<id>` room per conversation. HTTP services emit through `RealtimeService`, which avoids a gateway ↔ service import cycle. `message:send` returns its result through the socket.io **ack**. Events are fully typed via `ServerToClientEvents` / `ClientToServerEvents` in `@chat/shared`. To run more than one API instance, add `@socket.io/redis-adapter` in `common/adapters/socket-io.adapter.ts`, and move the in-memory presence counter to Redis.

**Pagination.** Messages use keyset pagination on `(createdAt, id)` with an opaque cursor, which stays fast on large tables. The list renders with `flex-col-reverse`, so it sticks to the bottom with no scroll code.

**Uploads.** All uploads go through Multer in memory, limited by `MAX_UPLOAD_BYTES` (10 MB per file by default; the web app checks the same limit in `use-attachment-uploads.ts`). File types are detected from the bytes (`file-type`), never from the name or the browser-supplied Content-Type. Files are written to `UPLOAD_DIR` and served at `/uploads` under random names. Swap in S3/R2 for production.

- **Avatars** become a 256×256 WebP.
- **Message attachments** use two steps: the client uploads first (`POST /api/attachments`), gets attachment ids back, and sends them with `message:send`. The server only links attachments the sender uploaded and hasn't used yet, in one transaction with the message. They keep the order the sender attached them in.
  - JPEG/PNG/WebP/AVIF are re-encoded to WebP (at most 2048 px), which strips EXIF/GPS. GIFs are kept as-is so they stay animated.
  - Every other file (including SVG and HTML) is stored without an extension and always served as a download (`Content-Disposition: attachment`), so it can never run scripts on our origin.
  - URLs are unguessable but public: anyone with the link can open the file. For stricter privacy, serve attachments through an authenticated endpoint or signed URLs.
  - Uploads that are never sent stay in the database and on disk. A periodic cleanup job (`@nestjs/schedule`) for unsent attachments older than a day is a good next step.

**Reactions.** One row per (message, user, emoji). `reaction:toggle` adds or removes a reaction and broadcasts the message's full reaction list as `reaction:update`. The client updates instantly (optimistically) and rolls back if the server refuses. Any emoji is accepted (validated with `\p{Extended_Pictographic}`), with at most 20 different emojis per message.

**Security defaults.** Helmet, CORS allow-list (`CORS_ORIGINS`), rate limiting (`@nestjs/throttler`, stricter on `/auth`), Argon2id password hashing with a constant-time path for unknown users, and redaction of auth headers and cookies in pino logs.

## Choices vs. the original wish-list

| Asked for          | Used                                                                                                    | Why                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| bcrypt             | `@node-rs/argon2` (Argon2id)                                                                            | OWASP's first recommendation. Prebuilt binaries, so no node-gyp on Windows, and no 72-byte input limit.                     |
| jwt                | `@nestjs/jwt` + a small global guard                                                                    | Same JWTs, without the Passport boilerplate.                                                                                |
| zod (+ nestjs-zod) | zod 4 + Nest's `StandardSchemaValidationPipe`                                                           | Built into Nest 12, so no extra package is needed.                                                                          |
| dotenv             | `@nestjs/config` + zod env schema                                                                       | Uses dotenv internally. The app refuses to boot on bad config. (`dotenv` is still used by `prisma.config.ts` and the seed.) |
| cors               | `app.enableCors()`                                                                                      | Built into Nest.                                                                                                            |
| formidable         | Multer (`FileInterceptor`)                                                                              | Nest's native upload path, with built-in `ParseFilePipe` validators.                                                        |
| mime               | `FileTypeValidator` (magic bytes)                                                                       | Checks the actual bytes instead of trusting the extension or Content-Type.                                                  |
| lodash             | `es-toolkit`                                                                                            | Modern, tree-shakable, faster drop-in.                                                                                      |
| minimist           | `node:util` `parseArgs`                                                                                 | Built into Node. Used by the seed script.                                                                                   |
| ESLint + Prettier  | **Oxlint** (type-aware) + Prettier                                                                      | Oxlint is Nest 12's default linter and is ~50–100× faster. It covers the TS, React Hooks/Compiler, a11y and import rules.   |
| Jest               | Vitest                                                                                                  | Nest 12's default, and native ESM.                                                                                          |
| (extra)            | TanStack Router, zustand, sonner, next-themes, date-fns, React Compiler, nestjs-pino, helmet, throttler | Type-safe routing, tiny client state, toasts, dark mode, auto-memoisation, structured logs, hardening.                      |

## Next ideas

Group-chat UI (the API already supports `type: "GROUP"`), a full emoji picker for reactions (e.g. `frimousse`), an image lightbox, upload progress bars, cleanup of unsent uploads, message edit/delete (the columns already exist), read receipts in the UI (a `conversation:read` event is already emitted), e2e tests in `apps/api/test`, a Dockerfile, and CI.
