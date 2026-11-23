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

Requirements: **Node 24+**, and **pnpm 12** via `corepack enable` (or `npm i -g pnpm`). For the database, use Docker, or point `DATABASE_URL` at any Postgres 14+.

```bash
pnpm install

# 1. Database (Docker: Postgres 18 on host port 5433)
pnpm db:up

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

## Scripts (root)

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

**Realtime.** socket.io authenticates in `server.use()` middleware, so no event runs before the user is known. Each socket joins `user:<id>` plus one `conv:<id>` room per conversation. HTTP services emit through `RealtimeService`, which avoids a gateway ↔ service import cycle. `message:send` returns its result through the socket.io **ack**. Events are fully typed via `ServerToClientEvents` / `ClientToServerEvents` in `@chat/shared`. To run more than one API instance, add `@socket.io/redis-adapter` in `common/adapters/socket-io.adapter.ts`, and move the in-memory presence counter to Redis.

**Pagination.** Messages use keyset pagination on `(createdAt, id)` with an opaque cursor, which stays fast on large tables. The list renders with `flex-col-reverse`, so it sticks to the bottom with no scroll code.

**Uploads.** Avatars go through Multer in memory with size and magic-byte type checks. sharp then makes a 256×256 WebP, which also strips EXIF/GPS. Files are written to `UPLOAD_DIR` and served at `/uploads`. Swap in S3/R2 for production.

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

Group-chat UI (the API already supports `type: "GROUP"`), image/file messages, message edit/delete (the columns already exist), read receipts in the UI (a `conversation:read` event is already emitted), e2e tests in `apps/api/test`, a Dockerfile, and CI.
