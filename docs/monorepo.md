# How this monorepo works

**English** · [Tiếng Việt](monorepo.vi.md)

A **monorepo** is one Git repository that holds several projects that can depend on each other.
This repo has three projects, which pnpm calls **workspace packages**:

```
private-chat-app/
├── apps/
│   ├── api/        @chat/api     NestJS + Prisma backend
│   └── web/        @chat/web     React 19 + Vite frontend
└── packages/
    └── shared/     @chat/shared  zod schemas, DTO types and socket event types used by both apps
```

Each package has its own `package.json`, dependencies and scripts. They all share:

- one lockfile (`pnpm-lock.yaml`)
- one install (`pnpm install` at the root installs everything)
- one set of tooling configs (lint, format, TypeScript base, editor)

The apps use the shared package through `"@chat/shared": "workspace:*"`. pnpm links the
local folder instead of downloading the package from npm. If you change a schema in
`packages/shared`, both apps pick it up and `pnpm typecheck` shows any place that no longer
matches.

> The other common setup is a **polyrepo**: separate `chat-api` and `chat-web` repos. You'd
> then have to publish the shared types to npm, or copy them into both repos, and keep the
> copies in sync by hand.

---

## 1. Adding a dependency

**Short answer:** you can `cd` into `apps/web`, but you don't need to. Running from the
root with `--filter` works the same and lets you stay in one terminal.

```bash
# From the repo root (recommended)
pnpm --filter @chat/web add date-fns          # runtime dependency of the frontend
pnpm --filter @chat/web add -D @types/foo     # dev-only dependency
pnpm --filter @chat/api add some-lib          # backend
pnpm --filter @chat/web remove date-fns       # remove one

# Same thing, from inside the folder
cd apps/web
pnpm add date-fns
```

Both commands update `apps/web/package.json` and the **root** `pnpm-lock.yaml`. Packages
still go into the single root `node_modules/.pnpm` store, so nothing is duplicated.

**Don't** run plain `pnpm add something` at the root. pnpm stops you with an error
because the root is not an app. Root-level tools, like the linter, need the `-w`
(workspace root) flag on purpose:

```bash
pnpm add -D -w some-dev-tool    # only for tooling that runs across the whole repo
```

### Special cases

| Situation                                                        | What to do                                                                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Both apps need the same library at the same version (e.g. `zod`) | Add the version once under `catalog:` in `pnpm-workspace.yaml`, then write `"zod": "catalog:"` in each `package.json` and run `pnpm install`. |
| One package should use another workspace package                 | `pnpm --filter @chat/web add @chat/shared@workspace:*`                                                                                        |
| Adding a shadcn component                                        | It reads `apps/web/components.json`, so run it in that folder: `cd apps/web && pnpm dlx shadcn@latest add dialog`                             |
| Install says a package's build scripts were ignored              | It's a native or codegen package (like `sharp`). Run `pnpm approve-builds`, or add it to `allowBuilds` in `pnpm-workspace.yaml`.              |
| Install refuses a version published in the last few days         | That's pnpm's supply-chain protection against brand-new releases. Wait a few days, or add `name@version` to `minimumReleaseAgeExclude`.       |
| Run a binary from one package                                    | `pnpm --filter @chat/api exec prisma --version`                                                                                               |

---

## 2. The root `package.json` scripts

Run them from the repo root with `pnpm <script>`. Most of them forward the work to the
packages:

- `pnpm -r <script>` (**recursive**) runs `<script>` in every package that defines it.
  It follows dependency order, so `shared` runs before the apps.
- `pnpm --filter <name> <script>` runs it in just one package.

### Development

| Script | What it runs                                                                                        | Details                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`  | `pnpm --filter @chat/shared build && pnpm --parallel --filter "./apps/*" --filter @chat/shared dev` | **Step 1:** builds `shared` once, because the apps import its compiled `dist/` output and would fail to start without it. **Step 2:** starts three watchers at the same time: `tsc --watch` for shared, `nest start --watch` for the API on :3000, and `vite` for the web app on :5173. `--parallel` runs them together and streams all their logs into your terminal. Press Ctrl+C once to stop all three. |

### Quality checks

| Script         | What it runs                | Details                                                                                                                                                                                                                                                                   |
| -------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build`        | `pnpm -r build`             | Production build of every package, in dependency order. **shared:** `tsc` writes `dist/`. **api:** `prisma generate`, then `nest build` writes `apps/api/dist`. **web:** `tsc -b`, then `vite build` writes `apps/web/dist`, which is static files you can host anywhere. |
| `typecheck`    | `pnpm -r typecheck`         | Type-checks every package without writing output (`tsc --noEmit` / `tsc -b`). This is the slowest check and the most thorough.                                                                                                                                            |
| `lint`         | `oxlint --type-aware`       | Runs **once from the root** over the whole repo with one config (`.oxlintrc.json`), instead of once per package. `--type-aware` turns on rules that need TypeScript types, such as catching a promise you forgot to `await`.                                              |
| `lint:fix`     | `oxlint --type-aware --fix` | Same as `lint`, plus it auto-fixes what it safely can.                                                                                                                                                                                                                    |
| `format`       | `prettier --write .`        | Reformats every file that isn't ignored (see `.prettierignore`).                                                                                                                                                                                                          |
| `format:check` | `prettier --check .`        | Only reports files that aren't formatted, without changing them. Use it in CI.                                                                                                                                                                                            |
| `test`         | `pnpm -r test`              | Runs Vitest once in each package that has tests. For watch mode: `pnpm --filter @chat/api test:watch`.                                                                                                                                                                    |

Before you push, run:
`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`.

### Database

| Script       | What it runs                    | Details                                                                                                                                                 |
| ------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db:up`      | `docker compose up -d postgres` | Starts the local Postgres 18 container in the background, on **host port 5433**. Only needed for the Docker setup (Option A in the README).             |
| `db:down`    | `docker compose down`           | Stops and removes the container. **Your data is kept** in the `pgdata` volume. Running `docker compose down -v` also deletes the data.                  |
| `db:migrate` | `prisma migrate dev` (in api)   | **For development.** Applies pending migrations. If you edited `schema.prisma`, it also creates a new migration file and regenerates the Prisma client. |
| `db:seed`    | `prisma db seed` (in api)       | Fills the database with fake users, conversations, messages and reactions. Pass options after `--`, e.g. `pnpm db:seed -- --users 50 --no-reset`.       |
| `db:studio`  | `prisma studio` (in api)        | Opens a web UI for browsing and editing the database.                                                                                                   |

The API package has more scripts that the root doesn't wrap. Run them with
`pnpm --filter @chat/api <name>`:

- `db:deploy` (`prisma migrate deploy`): applies existing migrations without creating new ones.
  Use it for hosted databases and production, like your Prisma Postgres.
- `db:reset`: drops everything, re-runs all migrations, then seeds. **Destructive.**
- `db:generate`: regenerates the Prisma client only.
- `start:prod`: runs the built API (`node dist/main.js`).
- `start:debug`: starts the API with the Node debugger attached.
- `test:cov`: runs tests with a coverage report.
- `test:e2e`: runs the end-to-end tests.

The web package also has `preview`, which serves the production build locally:
`pnpm --filter @chat/web preview`.

---

## 3. Linters: Oxlint vs ESLint vs Biome

A **linter** finds likely bugs and bad patterns. A **formatter** only fixes layout
(spacing, quotes, line breaks). This repo uses **Oxlint** to lint and **Prettier** to format.

|                               | **Oxlint** (used here)                                                                                                                                                               | **ESLint** (+ typescript-eslint)                                                            | **Biome**                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Written in                    | Rust                                                                                                                                                                                 | JavaScript                                                                                  | Rust                                                                      |
| Speed                         | Very fast. It lints this repo in well under a second, roughly 50–100× faster than ESLint.                                                                                            | Slowest, and type-aware rules make it much slower.                                          | Very fast                                                                 |
| Does formatting too?          | No. Pair it with Prettier, or Oxc's own formatter `oxfmt`.                                                                                                                           | No. Pair it with Prettier.                                                                  | Yes, linter and formatter in one tool.                                    |
| Type-aware rules              | Yes, through `oxlint-tsgolint`, which is built on the Go port of TypeScript. Covers the important ones: `no-floating-promises`, `no-misused-promises`, `await-thenable`, and others. | Yes, the most complete set, through typescript-eslint.                                      | Partly. It has its own type inference and covers fewer rules.             |
| Rules                         | 600+ built in, ported from ESLint, typescript-eslint, unicorn, react, jsx-a11y, import and vitest                                                                                    | The largest ecosystem. A plugin exists for almost everything.                               | Large built-in set, a bit smaller than Oxlint's for React and imports     |
| Custom or third-party plugins | Limited. JS plugin support is newer.                                                                                                                                                 | Best                                                                                        | Limited (GritQL plugins)                                                  |
| Config                        | One `.oxlintrc.json`, similar to ESLint's format                                                                                                                                     | `eslint.config.js` (flat config), the most flexible                                         | `biome.json`                                                              |
| Pick it when                  | You want ESLint's important rules at native speed, which is the case here.                                                                                                           | You need a specific plugin Oxlint doesn't have, or company rules written as ESLint plugins. | You want a single tool for linting and formatting and fewer dependencies. |

**Why Oxlint here:** it covers everything this stack needs: React hooks rules, a11y,
import cycles, Vitest, and the type-aware promise checks. It's fast enough to run on every
save, and its config format is close enough to ESLint's that switching back would be easy
if you ever need an ESLint-only plugin. Oxlint is also designed so you can run it _next to_
a slimmed-down ESLint config if a single missing rule ever matters.

Other tools you'll hear about:

- **`tsc`** (`pnpm typecheck`) is the TypeScript compiler. It catches type errors, which
  linters don't. You still need it; it isn't a linter.
- **Prettier vs Biome or oxfmt formatting:** Prettier is the most widely used and has
  the Tailwind class-sorting plugin this project uses. The Rust formatters are faster
  and produce nearly the same output.
- **Standard, XO** and similar are preset configs that wrap ESLint, not separate engines.

---

## 4. What each root file is for

| File / folder             | What it's for                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/`                   | The runnable applications: `api` and `web`.                                                                                                                                                                                                                                                                                                                                                        |
| `packages/`               | Libraries shared by the apps. Currently just `shared`.                                                                                                                                                                                                                                                                                                                                             |
| `docs/`                   | Project documentation: this monorepo guide, the setup-from-scratch guide (each in English and Vietnamese) and `postgres-tips-and-tricks.pdf`.                                                                                                                                                                                                                                                      |
| `node_modules/`           | Installed packages, created by `pnpm install`. Never commit or edit it.                                                                                                                                                                                                                                                                                                                            |
| `package.json`            | The repo root. Holds the scripts above. Its dev dependencies are the repo-wide tools (Oxlint, Prettier, TypeScript). `"private": true` stops it from being published. `"type": "module"` makes the repo ESM. `packageManager` pins pnpm 12.21.0, and Corepack uses that exact version. `engines` requires Node 24+.                                                                                |
| `pnpm-workspace.yaml`     | Declares the monorepo. **`packages`:** which folders are workspace packages. **`catalog`:** one place to set versions shared across packages, used as `"catalog:"`. **`allowBuilds`:** the only dependencies allowed to run install scripts (native binaries like `sharp` and `argon2`, and Prisma). **`minimumReleaseAgeExclude`:** exceptions to pnpm's "don't install brand-new releases" rule. |
| `pnpm-lock.yaml`          | The exact resolved version of every dependency, so every machine and CI installs the same thing. It's generated, so commit it but never edit it by hand.                                                                                                                                                                                                                                           |
| `tsconfig.base.json`      | Shared TypeScript settings: `strict`, `noUncheckedIndexedAccess`, ES2023 target, and others. Each package's `tsconfig.json` `extends` it and adds its own settings, for example DOM types for web and decorators for the API.                                                                                                                                                                      |
| `.oxlintrc.json`          | Linter config. **Plugins** to enable. **Categories:** correctness problems are errors; suspicious and performance problems are warnings. **Extra rules**, such as the promise checks and import cycles. **Ignored paths:** generated code and migrations. **Per-folder overrides:** Node settings for the API, browser settings for web, and relaxed rules for shadcn components and route files.  |
| `.prettierrc.json`        | Formatter config: double quotes, trailing commas, 100-character lines. It also sets up the Tailwind plugin, which sorts class names inside `className`, `cn()` and `cva()`.                                                                                                                                                                                                                        |
| `.prettierignore`         | Files Prettier skips: the lockfile, build output, generated code, migrations and uploaded files.                                                                                                                                                                                                                                                                                                   |
| `.editorconfig`           | Basic editor settings that work in any editor, not just VS Code: UTF-8, LF line endings, 2-space indent, and a final newline.                                                                                                                                                                                                                                                                      |
| `.gitattributes`          | Makes Git store text files with LF line endings, even on Windows, and treat images as binary. This prevents "every line changed" diffs.                                                                                                                                                                                                                                                            |
| `.gitignore`              | Things Git never tracks: `node_modules`, `dist`, `.env` files (secrets), generated Prisma client, uploads, coverage, logs.                                                                                                                                                                                                                                                                         |
| `.nvmrc`                  | The Node version for the project (`24`). Version managers like `nvm` and `fnm` read it: `nvm use`.                                                                                                                                                                                                                                                                                                 |
| `.vscode/settings.json`   | Workspace settings for VS Code: format on save with Prettier, apply Oxlint fixes on save, use the repo's TypeScript version, and mark generated files read-only.                                                                                                                                                                                                                                   |
| `.vscode/extensions.json` | Extensions VS Code suggests when the repo is opened: Oxc, Prettier, Tailwind CSS and Prisma.                                                                                                                                                                                                                                                                                                       |
| `docker-compose.yml`      | The optional local Postgres 18 container (user, password and database all `chat`), on host port 5433. It includes a health check and a named volume `pgdata` so data survives restarts.                                                                                                                                                                                                            |
| `README.md`               | How to set up and run the project, including the three database options.                                                                                                                                                                                                                                                                                                                           |
| `.git/`                   | Git's own data. Don't touch.                                                                                                                                                                                                                                                                                                                                                                       |

Each app has its own config files (`nest-cli.json`, `vite.config.ts`, `prisma.config.ts`,
`components.json`, `.env`, and others). They live in that app's folder because only that
app uses them.

---

## 5. What `pnpm --filter` means, and npm / Yarn / Bun equivalents

`--filter` (short form `-F`) tells pnpm **which workspace packages a command should run in**.
Without it, a command runs in the folder you're in. You can select packages by:

| Filter                     | Selects                                                              |
| -------------------------- | -------------------------------------------------------------------- |
| `--filter @chat/web`       | the package with that `name` in its `package.json`                   |
| `--filter "./apps/*"`      | every package under a folder                                         |
| `--filter @chat/web...`    | `web` **and everything it depends on** (here: `shared`)              |
| `--filter ...@chat/shared` | `shared` **and everything that depends on it** (both apps)           |
| `--filter "[origin/main]"` | only packages with files changed since `main`, which is useful in CI |

You can pass several filters, and `pnpm -r` means "all packages". `--filter` is
**pnpm syntax**. npm, Yarn and Bun all support workspaces too, but each spells it differently:

| Task                         | pnpm                            | npm                                              | Yarn (v4)                              | Bun                              |
| ---------------------------- | ------------------------------- | ------------------------------------------------ | -------------------------------------- | -------------------------------- |
| Add a dep to one package     | `pnpm --filter @chat/web add x` | `npm install x -w @chat/web`                     | `yarn workspace @chat/web add x`       | `cd apps/web && bun add x`       |
| Run a script in one package  | `pnpm --filter @chat/web dev`   | `npm run dev -w @chat/web`                       | `yarn workspace @chat/web dev`         | `bun --filter @chat/web dev`     |
| Run a script in all packages | `pnpm -r build`                 | `npm run build --workspaces --if-present`        | `yarn workspaces foreach -A run build` | `bun --filter "*" build`         |
| Dependency order             | yes, automatically              | **no**, it uses the order listed in `workspaces` | with `-t`                              | yes                              |
| Run in parallel              | `--parallel`                    | **no**, it runs one after another                | with `-p`                              | yes                              |
| Link a local package         | `"workspace:*"`                 | `"*"` (npm links it automatically)               | `"workspace:*"`                        | `"workspace:*"`                  |
| Shared versions (`catalog:`) | yes                             | no                                               | yes, in recent v4 releases             | yes                              |
| Workspace list lives in      | `pnpm-workspace.yaml`           | `"workspaces"` in `package.json`                 | `"workspaces"` in `package.json`       | `"workspaces"` in `package.json` |

So **yes, the same monorepo works with npm**, but this repo uses pnpm-only features, so it
won't run under npm as-is. Switching would mean:

- moving the package list into `"workspaces"` in `package.json`
- replacing `workspace:*` and `catalog:` with real version ranges
- rewriting `dev`, because npm can't run the three watchers in parallel without a helper like
  `concurrently`
- dropping `allowBuilds` and `minimumReleaseAgeExclude`

**Why pnpm:**

- **Faster installs:** it uses a shared, content-addressed store, so each package version is
  saved on disk once.
- **Strict `node_modules`:** your code can only import what its own `package.json` lists. With
  npm, a package that some other dependency installed is also importable, which hides missing
  dependencies until production.
- **The best workspace tooling of the four:** filters and catalogs.
