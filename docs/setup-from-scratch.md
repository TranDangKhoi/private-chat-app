# Setting up a project like this from scratch

**English** · [Tiếng Việt](setup-from-scratch.vi.md)

This guide has three parts: how this repo was actually built, how you can build the same
setup yourself, and how long that takes.

---

## 1. How this repo was built

There wasn't much magic, and only one generator is used in the repo itself. These were the
steps:

1. **Check what's current before choosing anything.** `npm view <package> version` shows the
   latest release. `npm view <package> peerDependencies engines --json` shows what it
   requires. That's how the setup found, for example, that NestJS 12 needs TypeScript 6 and
   doesn't support 7 yet.
2. **Generate a throwaway project to see the official defaults.** `nest new` was run in a
   scratch folder outside the repo, just to read what the NestJS team generates today. Its
   files were not copied in as-is.
3. **Write the files by hand,** in this order:
   1. the root files (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, lint,
      format and editor configs)
   2. `packages/shared`
   3. `apps/api`
   4. `apps/web`

   Writing them yourself means the project contains only what you chose, with no leftover
   demo code or duplicate configs.

4. **`pnpm install`, then `pnpm approve-builds`** to choose which packages may run install
   scripts. That command wrote `allowBuilds` into `pnpm-workspace.yaml`.
5. **The one generator, shadcn:** `pnpm dlx shadcn@latest init` in `apps/web`, then
   `pnpm dlx shadcn@latest add button input dialog ...`. Those components are meant to be
   generated and then owned by you.
6. **The first migration without a database:** `prisma migrate diff --from-empty --to-schema
prisma/schema.prisma --script` writes the SQL straight from the schema.
7. **Verify after every step:** `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and
   `pnpm build`. Then a smoke-test script that registers users, sends messages over the socket
   and checks the responses. It ran against **PGlite**, a throwaway Postgres that runs inside
   Node, so no real database was needed.

---

## 2. Doing it yourself

Generators are faster for a person than typing every file, so this recipe uses them and
then folds the results into the monorepo. Commands are for pnpm. Run them from the repo
root unless a step says otherwise.

### Step 0: Tools (once per computer)

- **Node 24+.** Use [fnm](https://github.com/Schniz/fnm) or nvm so you can switch versions.
- **`corepack enable`**, which gives you the exact pnpm version a project's `packageManager`
  field pins.
- **Docker Desktop,** only if you want a local Postgres container.
- **VS Code extensions:** Oxc, Prettier, Tailwind CSS, Prisma.

### Step 1: Root skeleton (~15 min)

```bash
mkdir my-app && cd my-app && git init
pnpm init                     # then edit package.json: "private": true, "type": "module"
mkdir -p apps packages/shared/src
```

Create `pnpm-workspace.yaml`:

```yaml
packages:
  - apps/*
  - packages/*
```

Add the repo-wide tools:

```bash
pnpm add -D -w typescript prettier prettier-plugin-tailwindcss oxlint oxlint-tsgolint
pnpm oxlint --init            # creates .oxlintrc.json
```

**Shortcut:** copy `tsconfig.base.json`, `.oxlintrc.json`, `.prettierrc.json`,
`.prettierignore`, `.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc` and `.vscode/`
from this repo. They don't contain anything specific to the chat app.

### Step 2: Frontend (~20 min)

```bash
cd apps
pnpm create vite web --template react-ts
cd web
```

1. Set `"name": "@scope/web"` in its `package.json`.
2. Delete its `eslint.config.js` and its eslint dependencies, since the root Oxlint
   replaces them.
3. Add Tailwind and shadcn:

   ```bash
   pnpm add tailwindcss @tailwindcss/vite
   pnpm dlx shadcn@latest init        # asks for style and base color, writes components.json
   ```

4. Add whatever else you need:

   ```bash
   pnpm add @tanstack/react-query @tanstack/react-router zustand zod react-hook-form
   pnpm add -D @tanstack/router-plugin
   ```

`pnpm dlx shadcn@latest init` can also create the Vite project for you, and it has a
monorepo option. Run `pnpm dlx shadcn@latest init --help` to see the choices.

### Step 3: Backend (~20 min)

```bash
cd apps
pnpm dlx @nestjs/cli new api --skip-git --package-manager pnpm --strict
cd api
rm -rf node_modules pnpm-lock.yaml .prettierrc eslint.config.mjs   # the root handles these
```

1. Set `"name": "@scope/api"` in its `package.json`.
2. Add the database:

   ```bash
   pnpm add @prisma/client @prisma/adapter-pg pg
   pnpm add -D prisma @types/pg
   pnpm prisma init                   # creates prisma/schema.prisma, prisma.config.ts and .env
   ```

### Step 4: Shared package (~10 min)

1. In `packages/shared`, add a `package.json` with `"name": "@scope/shared"`, an `exports`
   entry pointing at `dist/`, and `build` and `dev` scripts. Also add a `tsconfig.json` that
   extends the base config. Copy this repo's versions to start.
2. Link it into both apps:

   ```bash
   pnpm --filter @scope/web --filter @scope/api add @scope/shared@workspace:*
   ```

### Step 5: Root scripts and first run (~15 min)

1. Copy the `scripts` block from this repo's root `package.json`.
2. Add `docker-compose.yml` if you want a local database.
3. Run:

   ```bash
   pnpm install && pnpm approve-builds
   pnpm dev
   ```

### Step 6: The check loop

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Get this passing **before** you write features, and keep it passing. Most "the setup is
broken" problems show up here first.

### The fastest option: reuse this repo

To reuse this repo, start the new project from a copy of it.

1. Make a copy:
   - On GitHub, mark this repo as a **template repository** (Settings → General). Then click
     _Use this template_.
   - Or clone it and delete `.git`.
2. Find and replace the `@chat/` package scope with your own.
3. Delete the chat features:
   - `features/chat`
   - the chat routes
   - the API modules `conversations`, `messages`, `chat` and `attachments`
   - their Prisma models
4. Keep auth, config, logging, the realtime setup and all the tooling.

---

## 3. How long it takes

These are rough estimates for someone comfortable with TypeScript, React and Node:

| Goal                                                                                                                     | First time              | After you've done it once |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ------------------------- |
| Empty monorepo: both apps run, lint, format and typecheck pass (steps 0–6)                                               | 2–4 hours               | ~1 hour                   |
| New project from a copy of this repo (above)                                                                             | ~30–60 min              | ~20 min                   |
| Today's full app: auth with refresh tokens, Prisma schema and migrations, realtime chat, uploads, reactions, seed, tests | several days to 2 weeks | a few days                |

Most of the time goes to **version conflicts and config errors**, not typing. Examples from
this project:

- NestJS 12 requires TypeScript 6, not 7.
- pnpm 12 renamed a setting (`onlyBuiltDependencies` became `allowBuilds`).
- TanStack Query deprecated some method signatures, which is the warning you hit.
- ESM import paths need the `.js` suffix on the backend.

These habits make it faster:

- Read each tool's **current** "getting started" page. Blog posts and AI answers go out of
  date quickly.
- Add **one tool at a time** and run the check loop after each one. Then, when something
  breaks, you know what caused it.
- Keep a working repo, like this one, to copy configs from.

**Is it worth doing once by hand?** Yes. After building a skeleton yourself, you'll know
what every file does. Then you can let generators, templates or AI do it next time, and
still be able to fix things when they break.
