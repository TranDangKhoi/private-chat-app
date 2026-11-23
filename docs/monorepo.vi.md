# Monorepo này hoạt động như thế nào

[English](monorepo.md) · **Tiếng Việt**

**Monorepo** là một Git repository chứa nhiều project có thể phụ thuộc lẫn nhau.
Repo này có ba project, pnpm gọi chúng là **workspace package**:

```
private-chat-app/
├── apps/
│   ├── api/        @chat/api     Backend NestJS + Prisma
│   └── web/        @chat/web     Frontend React 19 + Vite
└── packages/
    └── shared/     @chat/shared  zod schema, kiểu DTO và kiểu socket event dùng chung cho cả hai app
```

Mỗi package có `package.json`, dependency và script riêng. Tất cả dùng chung:

- một lockfile (`pnpm-lock.yaml`)
- một lần cài đặt (`pnpm install` ở thư mục gốc cài mọi thứ)
- một bộ cấu hình công cụ (lint, format, TypeScript base, editor)

Các app dùng package shared qua `"@chat/shared": "workspace:*"`. pnpm liên kết (link) thẳng
tới thư mục local thay vì tải package từ npm. Nếu bạn sửa một schema trong `packages/shared`,
cả hai app đều nhận thay đổi ngay, và `pnpm typecheck` sẽ chỉ ra mọi chỗ không còn khớp.

> Cách tổ chức phổ biến còn lại là **polyrepo**: tách thành hai repo `chat-api` và `chat-web`.
> Khi đó bạn phải publish các kiểu dùng chung lên npm, hoặc copy vào cả hai repo, rồi tự tay
> giữ các bản copy đồng bộ với nhau.

---

## 1. Thêm một dependency

**Trả lời ngắn:** bạn có thể `cd` vào `apps/web`, nhưng không bắt buộc. Chạy từ thư mục gốc
với `--filter` cho kết quả y hệt và bạn chỉ cần một terminal.

```bash
# Từ thư mục gốc của repo (khuyên dùng)
pnpm --filter @chat/web add date-fns          # dependency chạy thật của frontend
pnpm --filter @chat/web add -D @types/foo     # dependency chỉ dùng khi dev
pnpm --filter @chat/api add some-lib          # backend
pnpm --filter @chat/web remove date-fns       # gỡ một package

# Tương đương, chạy từ bên trong thư mục
cd apps/web
pnpm add date-fns
```

Cả hai cách đều cập nhật `apps/web/package.json` và `pnpm-lock.yaml` **ở thư mục gốc**.
Package vẫn nằm trong một kho duy nhất `node_modules/.pnpm` ở gốc, nên không bị cài trùng.

**Đừng** chạy `pnpm add something` trơn ở thư mục gốc. pnpm sẽ báo lỗi và dừng lại vì thư mục
gốc không phải là một app. Công cụ dùng cho cả repo, như linter, phải thêm cờ `-w`
(workspace root) một cách có chủ đích:

```bash
pnpm add -D -w some-dev-tool    # chỉ dành cho công cụ chạy trên toàn bộ repo
```

### Các trường hợp đặc biệt

| Tình huống                                                     | Cách làm                                                                                                                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cả hai app cần cùng một thư viện, cùng phiên bản (ví dụ `zod`) | Khai báo phiên bản một lần trong `catalog:` ở `pnpm-workspace.yaml`, sau đó ghi `"zod": "catalog:"` trong từng `package.json` và chạy `pnpm install`.               |
| Một package cần dùng một workspace package khác                | `pnpm --filter @chat/web add @chat/shared@workspace:*`                                                                                                              |
| Thêm một component shadcn                                      | Lệnh này đọc `apps/web/components.json`, nên hãy chạy trong thư mục đó: `cd apps/web && pnpm dlx shadcn@latest add dialog`                                          |
| Lúc cài báo build script của một package bị bỏ qua             | Đó là package native hoặc sinh code (như `sharp`). Chạy `pnpm approve-builds`, hoặc thêm nó vào `allowBuilds` trong `pnpm-workspace.yaml`.                          |
| Lúc cài từ chối một phiên bản mới phát hành vài ngày           | Đó là cơ chế bảo vệ chuỗi cung ứng (supply chain) của pnpm, chặn các bản phát hành quá mới. Đợi vài ngày, hoặc thêm `ten@phien-ban` vào `minimumReleaseAgeExclude`. |
| Chạy một lệnh (binary) của một package                         | `pnpm --filter @chat/api exec prisma --version`                                                                                                                     |

---

## 2. Các script trong `package.json` ở thư mục gốc

Chạy từ thư mục gốc bằng `pnpm <script>`. Phần lớn script chuyển việc xuống các package:

- `pnpm -r <script>` (**recursive**, đệ quy) chạy `<script>` trong mọi package có định nghĩa
  script đó. Lệnh chạy theo thứ tự phụ thuộc, nên `shared` chạy trước các app.
- `pnpm --filter <tên> <script>` chỉ chạy trong một package.

### Phát triển (development)

| Script | Lệnh thực tế                                                                                        | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`  | `pnpm --filter @chat/shared build && pnpm --parallel --filter "./apps/*" --filter @chat/shared dev` | **Bước 1:** build `shared` một lần, vì các app import code đã biên dịch trong `dist/` của nó và sẽ không khởi động được nếu thiếu. **Bước 2:** chạy đồng thời ba watcher: `tsc --watch` cho shared, `nest start --watch` cho API ở cổng :3000, và `vite` cho web app ở cổng :5173. `--parallel` chạy chúng cùng lúc và gộp log của cả ba vào terminal của bạn. Nhấn Ctrl+C một lần để dừng cả ba. |

### Kiểm tra chất lượng

| Script         | Lệnh thực tế                | Chi tiết                                                                                                                                                                                                                                                                   |
| -------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build`        | `pnpm -r build`             | Build production cho mọi package, theo thứ tự phụ thuộc. **shared:** `tsc` xuất ra `dist/`. **api:** `prisma generate`, rồi `nest build` xuất ra `apps/api/dist`. **web:** `tsc -b`, rồi `vite build` xuất ra `apps/web/dist`. Đây là các file tĩnh, host ở đâu cũng được. |
| `typecheck`    | `pnpm -r typecheck`         | Kiểm tra kiểu cho mọi package mà không xuất file (`tsc --noEmit` / `tsc -b`). Đây là bước kiểm tra chậm nhất và kỹ nhất.                                                                                                                                                   |
| `lint`         | `oxlint --type-aware`       | Chạy **một lần từ thư mục gốc** trên toàn repo với một file cấu hình (`.oxlintrc.json`), thay vì chạy riêng từng package. `--type-aware` bật các rule cần thông tin kiểu của TypeScript, ví dụ phát hiện promise bạn quên `await`.                                         |
| `lint:fix`     | `oxlint --type-aware --fix` | Giống `lint`, đồng thời tự sửa những gì sửa được một cách an toàn.                                                                                                                                                                                                         |
| `format`       | `prettier --write .`        | Định dạng lại mọi file không bị bỏ qua (xem `.prettierignore`).                                                                                                                                                                                                            |
| `format:check` | `prettier --check .`        | Chỉ liệt kê các file chưa đúng định dạng, không sửa gì. Dùng trong CI.                                                                                                                                                                                                     |
| `test`         | `pnpm -r test`              | Chạy Vitest một lần trong mỗi package có test. Chế độ watch: `pnpm --filter @chat/api test:watch`.                                                                                                                                                                         |

Trước khi push, hãy chạy:
`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`.

### Cơ sở dữ liệu

| Script       | Lệnh thực tế                     | Chi tiết                                                                                                                                                 |
| ------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db:up`      | `docker compose up -d postgres`  | Chạy container Postgres 18 local ở chế độ nền, trên **cổng 5433 của máy bạn**. Chỉ cần khi dùng Docker (Option A trong README).                          |
| `db:down`    | `docker compose down`            | Dừng và xoá container. **Dữ liệu vẫn được giữ** trong volume `pgdata`. Lệnh `docker compose down -v` thì xoá luôn dữ liệu.                               |
| `db:migrate` | `prisma migrate dev` (trong api) | **Dùng khi phát triển.** Áp dụng các migration chưa chạy. Nếu bạn đã sửa `schema.prisma`, lệnh này còn tạo file migration mới và sinh lại Prisma client. |
| `db:seed`    | `prisma db seed` (trong api)     | Đổ dữ liệu giả vào database: người dùng, cuộc trò chuyện, tin nhắn và reaction. Truyền tuỳ chọn sau `--`, ví dụ `pnpm db:seed -- --users 50 --no-reset`. |
| `db:studio`  | `prisma studio` (trong api)      | Mở giao diện web để xem và sửa dữ liệu trong database.                                                                                                   |

Package API còn có các script khác mà thư mục gốc không bọc lại. Chạy chúng bằng
`pnpm --filter @chat/api <tên>`:

- `db:deploy` (`prisma migrate deploy`): áp dụng các migration có sẵn, không tạo migration mới.
  Dùng cho database được host và production, như Prisma Postgres bạn đang dùng.
- `db:reset`: xoá sạch mọi thứ, chạy lại toàn bộ migration rồi seed. **Mất hết dữ liệu.**
- `db:generate`: chỉ sinh lại Prisma client.
- `start:prod`: chạy bản API đã build (`node dist/main.js`).
- `start:debug`: chạy API kèm Node debugger.
- `test:cov`: chạy test kèm báo cáo coverage.
- `test:e2e`: chạy các test end-to-end.

Package web còn có `preview`, dùng để chạy thử bản build production trên máy:
`pnpm --filter @chat/web preview`.

---

## 3. Linter: Oxlint vs ESLint vs Biome

**Linter** tìm các lỗi tiềm ẩn và cách viết không tốt. **Formatter** chỉ sửa cách trình bày
(khoảng trắng, dấu nháy, xuống dòng). Repo này dùng **Oxlint** để lint và **Prettier** để format.

|                                | **Oxlint** (đang dùng)                                                                                                                                                        | **ESLint** (+ typescript-eslint)                                                               | **Biome**                                                                   |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Viết bằng                      | Rust                                                                                                                                                                          | JavaScript                                                                                     | Rust                                                                        |
| Tốc độ                         | Rất nhanh. Lint cả repo này chưa tới một giây, nhanh hơn ESLint khoảng 50–100 lần.                                                                                            | Chậm nhất, và bật các rule type-aware còn chậm hơn nhiều.                                      | Rất nhanh                                                                   |
| Có format luôn không?          | Không. Dùng kèm Prettier, hoặc formatter `oxfmt` của chính Oxc.                                                                                                               | Không. Dùng kèm Prettier.                                                                      | Có, linter và formatter trong cùng một công cụ.                             |
| Rule type-aware                | Có, qua `oxlint-tsgolint`, xây trên bản port TypeScript sang Go. Có đủ các rule quan trọng: `no-floating-promises`, `no-misused-promises`, `await-thenable` và các rule khác. | Có, bộ đầy đủ nhất, qua typescript-eslint.                                                     | Một phần. Biome tự suy luận kiểu và có ít rule hơn.                         |
| Rule                           | Hơn 600 rule có sẵn, port từ ESLint, typescript-eslint, unicorn, react, jsx-a11y, import và vitest                                                                            | Hệ sinh thái lớn nhất. Gần như việc gì cũng có plugin.                                         | Bộ rule có sẵn lớn, ít hơn Oxlint một chút ở phần React và import           |
| Plugin tự viết hoặc bên thứ ba | Hạn chế. Hỗ trợ plugin JS còn mới.                                                                                                                                            | Tốt nhất                                                                                       | Hạn chế (plugin GritQL)                                                     |
| Cấu hình                       | Một file `.oxlintrc.json`, định dạng gần giống ESLint                                                                                                                         | `eslint.config.js` (flat config), linh hoạt nhất                                               | `biome.json`                                                                |
| Nên chọn khi                   | Bạn muốn các rule quan trọng của ESLint với tốc độ native, như repo này.                                                                                                      | Bạn cần một plugin mà Oxlint chưa có, hoặc công ty có rule riêng viết dưới dạng plugin ESLint. | Bạn muốn một công cụ duy nhất cho cả lint lẫn format, và ít dependency hơn. |

**Vì sao dùng Oxlint ở đây:** nó có đủ những gì stack này cần: rule cho React hooks, a11y,
import vòng (import cycle), Vitest, và các kiểm tra promise type-aware. Nó đủ nhanh để chạy mỗi
lần lưu file. Định dạng cấu hình của nó đủ giống ESLint, nên nếu sau này cần một plugin chỉ
ESLint mới có thì chuyển lại cũng dễ. Oxlint cũng được thiết kế để chạy _song song_ với một cấu
hình ESLint rút gọn, phòng khi bạn thật sự cần một rule nó còn thiếu.

Các công cụ khác bạn sẽ hay nghe tới:

- **`tsc`** (`pnpm typecheck`) là trình biên dịch TypeScript. Nó bắt lỗi kiểu, thứ mà linter
  không bắt. Bạn vẫn cần nó; nó không phải là linter.
- **Prettier so với phần format của Biome hoặc oxfmt:** Prettier được dùng rộng rãi nhất và có
  plugin sắp xếp class Tailwind mà project này đang dùng. Các formatter viết bằng Rust nhanh hơn
  và cho kết quả gần như giống hệt.
- **Standard, XO** và các công cụ tương tự là bộ cấu hình dựng sẵn bọc ESLint, không phải
  engine riêng.

---

## 4. Vai trò của từng file ở thư mục gốc

| File / thư mục            | Dùng để làm gì                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/`                   | Các ứng dụng chạy được: `api` và `web`.                                                                                                                                                                                                                                                                                                                                                                    |
| `packages/`               | Thư viện dùng chung giữa các app. Hiện chỉ có `shared`.                                                                                                                                                                                                                                                                                                                                                    |
| `docs/`                   | Tài liệu của project: hướng dẫn monorepo này, hướng dẫn tự dựng project (mỗi cái có bản tiếng Anh và tiếng Việt) và `postgres-tips-and-tricks.pdf`.                                                                                                                                                                                                                                                        |
| `node_modules/`           | Các package đã cài, do `pnpm install` tạo ra. Không bao giờ commit hay sửa tay.                                                                                                                                                                                                                                                                                                                            |
| `package.json`            | Gốc của repo. Chứa các script ở trên. Dev dependency của nó là các công cụ dùng cho cả repo (Oxlint, Prettier, TypeScript). `"private": true` chặn việc lỡ publish lên npm. `"type": "module"` cho cả repo dùng ESM. `packageManager` cố định pnpm 12.21.0, và Corepack dùng đúng phiên bản này. `engines` yêu cầu Node 24 trở lên.                                                                        |
| `pnpm-workspace.yaml`     | Khai báo monorepo. **`packages`:** những thư mục nào là workspace package. **`catalog`:** nơi duy nhất đặt phiên bản dùng chung cho các package, dùng bằng `"catalog:"`. **`allowBuilds`:** các dependency duy nhất được phép chạy script lúc cài (binary native như `sharp` và `argon2`, và Prisma). **`minimumReleaseAgeExclude`:** các ngoại lệ cho quy tắc "không cài bản phát hành quá mới" của pnpm. |
| `pnpm-lock.yaml`          | Phiên bản chính xác đã được chọn cho từng dependency, để mọi máy và CI cài giống hệt nhau. File này được sinh tự động: hãy commit nó, nhưng không bao giờ sửa tay.                                                                                                                                                                                                                                         |
| `tsconfig.base.json`      | Cấu hình TypeScript dùng chung: `strict`, `noUncheckedIndexedAccess`, target ES2023 và các tuỳ chọn khác. `tsconfig.json` của từng package `extends` file này rồi thêm cấu hình riêng, ví dụ kiểu DOM cho web và decorator cho API.                                                                                                                                                                        |
| `.oxlintrc.json`          | Cấu hình linter. **Plugin** được bật. **Nhóm rule:** lỗi về tính đúng đắn là error; code đáng ngờ và vấn đề hiệu năng là warning. **Rule bổ sung**, như kiểm tra promise và import vòng. **Đường dẫn bỏ qua:** code sinh tự động và migration. **Ghi đè theo thư mục:** môi trường Node cho API, môi trường trình duyệt cho web, và nới lỏng rule cho component shadcn và file route.                      |
| `.prettierrc.json`        | Cấu hình formatter: nháy kép, dấu phẩy cuối, dòng tối đa 100 ký tự. Nó cũng cấu hình plugin Tailwind để sắp xếp tên class trong `className`, `cn()` và `cva()`.                                                                                                                                                                                                                                            |
| `.prettierignore`         | Những file Prettier bỏ qua: lockfile, kết quả build, code sinh tự động, migration và file người dùng upload.                                                                                                                                                                                                                                                                                               |
| `.editorconfig`           | Cấu hình editor cơ bản, dùng được với mọi editor chứ không riêng VS Code: UTF-8, xuống dòng kiểu LF, thụt lề 2 dấu cách, và có dòng trống cuối file.                                                                                                                                                                                                                                                       |
| `.gitattributes`          | Bắt Git lưu file text với kiểu xuống dòng LF, kể cả trên Windows, và coi ảnh là file nhị phân. Nhờ vậy tránh được diff kiểu "dòng nào cũng bị đổi".                                                                                                                                                                                                                                                        |
| `.gitignore`              | Những thứ Git không bao giờ theo dõi: `node_modules`, `dist`, file `.env` (chứa bí mật), Prisma client sinh tự động, file upload, coverage, log.                                                                                                                                                                                                                                                           |
| `.nvmrc`                  | Phiên bản Node của project (`24`). Các trình quản lý phiên bản như `nvm` và `fnm` đọc file này: `nvm use`.                                                                                                                                                                                                                                                                                                 |
| `.vscode/settings.json`   | Cấu hình workspace cho VS Code: format bằng Prettier khi lưu, áp dụng bản sửa của Oxlint khi lưu, dùng phiên bản TypeScript của repo, và đánh dấu file sinh tự động là chỉ đọc.                                                                                                                                                                                                                            |
| `.vscode/extensions.json` | Các extension VS Code gợi ý cài khi mở repo: Oxc, Prettier, Tailwind CSS và Prisma.                                                                                                                                                                                                                                                                                                                        |
| `docker-compose.yml`      | Container Postgres 18 local (không bắt buộc), user, mật khẩu và tên database đều là `chat`, trên cổng 5433 của máy bạn. Có health check và volume tên `pgdata` để dữ liệu còn nguyên sau khi khởi động lại.                                                                                                                                                                                                |
| `README.md`               | Cách cài đặt và chạy project, gồm cả ba lựa chọn database.                                                                                                                                                                                                                                                                                                                                                 |
| `.git/`                   | Dữ liệu nội bộ của Git. Đừng động vào.                                                                                                                                                                                                                                                                                                                                                                     |

Mỗi app có file cấu hình riêng (`nest-cli.json`, `vite.config.ts`, `prisma.config.ts`,
`components.json`, `.env` và các file khác). Chúng nằm trong thư mục của app đó vì chỉ app đó
dùng.

---

## 5. `pnpm --filter` nghĩa là gì, và cách làm tương đương trong npm / Yarn / Bun

`--filter` (viết tắt `-F`) cho pnpm biết **lệnh sẽ chạy trong những workspace package nào**.
Không có nó, lệnh chạy trong thư mục bạn đang đứng. Bạn có thể chọn package theo:

| Filter                     | Chọn                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| `--filter @chat/web`       | package có `name` đó trong `package.json`                          |
| `--filter "./apps/*"`      | mọi package trong một thư mục                                      |
| `--filter @chat/web...`    | `web` **và mọi thứ nó phụ thuộc vào** (ở đây là `shared`)          |
| `--filter ...@chat/shared` | `shared` **và mọi thứ phụ thuộc vào nó** (cả hai app)              |
| `--filter "[origin/main]"` | chỉ những package có file thay đổi so với `main`, hữu ích trong CI |

Bạn có thể truyền nhiều filter, còn `pnpm -r` nghĩa là "tất cả package". `--filter` là
**cú pháp riêng của pnpm**. npm, Yarn và Bun đều hỗ trợ workspace, nhưng mỗi cái viết một kiểu:

| Việc cần làm                      | pnpm                            | npm                                                    | Yarn (v4)                              | Bun                                 |
| --------------------------------- | ------------------------------- | ------------------------------------------------------ | -------------------------------------- | ----------------------------------- |
| Thêm dep vào một package          | `pnpm --filter @chat/web add x` | `npm install x -w @chat/web`                           | `yarn workspace @chat/web add x`       | `cd apps/web && bun add x`          |
| Chạy script trong một package     | `pnpm --filter @chat/web dev`   | `npm run dev -w @chat/web`                             | `yarn workspace @chat/web dev`         | `bun --filter @chat/web dev`        |
| Chạy script trong mọi package     | `pnpm -r build`                 | `npm run build --workspaces --if-present`              | `yarn workspaces foreach -A run build` | `bun --filter "*" build`            |
| Theo thứ tự phụ thuộc             | có, tự động                     | **không**, chạy theo thứ tự liệt kê trong `workspaces` | với `-t`                               | có                                  |
| Chạy song song                    | `--parallel`                    | **không**, chạy lần lượt                               | với `-p`                               | có                                  |
| Liên kết package local            | `"workspace:*"`                 | `"*"` (npm tự liên kết)                                | `"workspace:*"`                        | `"workspace:*"`                     |
| Phiên bản dùng chung (`catalog:`) | có                              | không                                                  | có, ở các bản v4 gần đây               | có                                  |
| Danh sách workspace nằm ở         | `pnpm-workspace.yaml`           | `"workspaces"` trong `package.json`                    | `"workspaces"` trong `package.json`    | `"workspaces"` trong `package.json` |

Vậy **có, cùng kiểu monorepo này chạy được với npm**, nhưng repo này dùng tính năng chỉ pnpm mới
có, nên để nguyên thì không chạy bằng npm được. Muốn chuyển sang npm thì phải:

- chuyển danh sách package vào `"workspaces"` trong `package.json`
- thay `workspace:*` và `catalog:` bằng khoảng phiên bản thật
- viết lại `dev`, vì npm không chạy song song ba watcher được nếu không có công cụ phụ như
  `concurrently`
- bỏ `allowBuilds` và `minimumReleaseAgeExclude`

**Vì sao chọn pnpm:**

- **Cài nhanh hơn:** pnpm dùng một kho chung đánh địa chỉ theo nội dung, nên mỗi phiên bản
  package chỉ lưu trên ổ đĩa một lần.
- **`node_modules` chặt chẽ:** code chỉ import được những gì chính `package.json` của nó khai
  báo. Với npm, một package do dependency khác cài vào cũng import được, nên lỗi thiếu
  dependency bị che đi cho tới khi lên production.
- **Công cụ workspace tốt nhất trong bốn cái:** filter và catalog.
