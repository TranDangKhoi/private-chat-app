# Tự dựng một project như thế này từ đầu

[English](setup-from-scratch.md) · **Tiếng Việt**

Hướng dẫn này gồm ba phần: repo này thực tế đã được dựng như thế nào, cách bạn tự dựng một bộ
khung giống vậy, và việc đó mất bao lâu.

---

## 1. Repo này đã được dựng như thế nào

Không có gì thần kỳ, và trong repo chỉ dùng đúng một công cụ sinh code. Các bước như sau:

1. **Kiểm tra phiên bản hiện tại trước khi chọn bất cứ thứ gì.** `npm view <package> version`
   cho biết bản phát hành mới nhất. `npm view <package> peerDependencies engines --json` cho
   biết package đó yêu cầu gì. Nhờ vậy mới phát hiện ra, ví dụ, NestJS 12 cần TypeScript 6 và
   chưa hỗ trợ bản 7.
2. **Sinh một project nháp để xem cấu hình mặc định chính thức.** Lệnh `nest new` được chạy
   trong một thư mục nháp bên ngoài repo, chỉ để đọc xem đội NestJS hiện sinh ra những gì. Các
   file đó không được copy nguyên vào repo.
3. **Tự viết các file,** theo thứ tự:
   1. các file ở thư mục gốc (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, cấu
      hình lint, format và editor)
   2. `packages/shared`
   3. `apps/api`
   4. `apps/web`

   Tự viết nghĩa là project chỉ chứa những gì bạn chọn, không có code demo thừa hay cấu hình
   bị trùng.

4. **`pnpm install`, rồi `pnpm approve-builds`** để chọn package nào được chạy script lúc cài.
   Lệnh này ghi `allowBuilds` vào `pnpm-workspace.yaml`.
5. **Công cụ sinh code duy nhất, shadcn:** chạy `pnpm dlx shadcn@latest init` trong `apps/web`,
   rồi `pnpm dlx shadcn@latest add button input dialog ...`. Các component này vốn được thiết kế
   để sinh ra rồi thuộc về bạn.
6. **Migration đầu tiên mà không cần database:** `prisma migrate diff --from-empty --to-schema
prisma/schema.prisma --script` viết SQL thẳng từ schema.
7. **Kiểm tra sau mỗi bước:** `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` và
   `pnpm build`. Sau đó là một script smoke test: đăng ký người dùng, gửi tin nhắn qua socket
   và kiểm tra phản hồi. Script chạy trên **PGlite**, một Postgres dùng xong bỏ chạy ngay trong
   Node, nên không cần database thật.

---

## 2. Tự làm

Với người, dùng công cụ sinh code nhanh hơn gõ từng file, nên công thức dưới đây dùng chúng rồi
gộp kết quả vào monorepo. Các lệnh dùng pnpm. Chạy từ thư mục gốc của repo, trừ khi bước đó ghi
khác.

### Bước 0: Công cụ (một lần cho mỗi máy)

- **Node 24 trở lên.** Dùng [fnm](https://github.com/Schniz/fnm) hoặc nvm để đổi phiên bản dễ
  dàng.
- **`corepack enable`**, để có đúng phiên bản pnpm mà trường `packageManager` của project cố
  định.
- **Docker Desktop,** chỉ khi bạn muốn chạy Postgres bằng container trên máy.
- **Extension VS Code:** Oxc, Prettier, Tailwind CSS, Prisma.

### Bước 1: Khung thư mục gốc (~15 phút)

```bash
mkdir my-app && cd my-app && git init
pnpm init                     # rồi sửa package.json: "private": true, "type": "module"
mkdir -p apps packages/shared/src
```

Tạo `pnpm-workspace.yaml`:

```yaml
packages:
  - apps/*
  - packages/*
```

Thêm các công cụ dùng cho cả repo:

```bash
pnpm add -D -w typescript prettier prettier-plugin-tailwindcss oxlint oxlint-tsgolint
pnpm oxlint --init            # tạo .oxlintrc.json
```

**Đường tắt:** copy `tsconfig.base.json`, `.oxlintrc.json`, `.prettierrc.json`,
`.prettierignore`, `.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc` và `.vscode/` từ
repo này. Chúng không chứa gì riêng của app chat.

### Bước 2: Frontend (~20 phút)

```bash
cd apps
pnpm create vite web --template react-ts
cd web
```

1. Đặt `"name": "@scope/web"` trong `package.json` của nó.
2. Xoá `eslint.config.js` và các dependency eslint của nó, vì Oxlint ở thư mục gốc đã thay
   thế.
3. Thêm Tailwind và shadcn:

   ```bash
   pnpm add tailwindcss @tailwindcss/vite
   pnpm dlx shadcn@latest init        # hỏi style và màu nền, tạo components.json
   ```

4. Thêm những gì bạn cần:

   ```bash
   pnpm add @tanstack/react-query @tanstack/react-router zustand zod react-hook-form
   pnpm add -D @tanstack/router-plugin
   ```

`pnpm dlx shadcn@latest init` cũng có thể tự tạo project Vite cho bạn, và có tuỳ chọn cho
monorepo. Chạy `pnpm dlx shadcn@latest init --help` để xem các lựa chọn.

### Bước 3: Backend (~20 phút)

```bash
cd apps
pnpm dlx @nestjs/cli new api --skip-git --package-manager pnpm --strict
cd api
rm -rf node_modules pnpm-lock.yaml .prettierrc eslint.config.mjs   # thư mục gốc lo phần này
```

1. Đặt `"name": "@scope/api"` trong `package.json` của nó.
2. Thêm database:

   ```bash
   pnpm add @prisma/client @prisma/adapter-pg pg
   pnpm add -D prisma @types/pg
   pnpm prisma init                   # tạo prisma/schema.prisma, prisma.config.ts và .env
   ```

### Bước 4: Package shared (~10 phút)

1. Trong `packages/shared`, thêm một `package.json` với `"name": "@scope/shared"`, mục
   `exports` trỏ tới `dist/`, cùng script `build` và `dev`. Thêm cả một `tsconfig.json` kế thừa
   (`extends`) cấu hình base. Copy bản của repo này để bắt đầu.
2. Liên kết nó vào cả hai app:

   ```bash
   pnpm --filter @scope/web --filter @scope/api add @scope/shared@workspace:*
   ```

### Bước 5: Script ở thư mục gốc và chạy lần đầu (~15 phút)

1. Copy khối `scripts` từ `package.json` ở thư mục gốc của repo này.
2. Thêm `docker-compose.yml` nếu bạn muốn database local.
3. Chạy:

   ```bash
   pnpm install && pnpm approve-builds
   pnpm dev
   ```

### Bước 6: Vòng kiểm tra

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Làm cho vòng này chạy qua hết **trước khi** viết tính năng, và giữ cho nó luôn qua. Phần lớn
lỗi kiểu "bộ khung bị hỏng" sẽ lộ ra ở đây trước tiên.

### Cách nhanh nhất: dùng lại repo này

Để dùng lại repo này, hãy bắt đầu project mới từ một bản copy của nó.

1. Tạo bản copy:
   - Trên GitHub, đánh dấu repo này là **template repository** (Settings → General). Sau đó
     bấm _Use this template_.
   - Hoặc clone về rồi xoá thư mục `.git`.
2. Tìm và thay scope package `@chat/` bằng scope của bạn.
3. Xoá các tính năng chat:
   - `features/chat`
   - các route chat
   - các module API `conversations`, `messages`, `chat` và `attachments`
   - các model Prisma của chúng
4. Giữ lại auth, config, logging, phần thiết lập realtime và toàn bộ công cụ.

---

## 3. Mất bao lâu

Đây là ước lượng sơ bộ cho người đã quen TypeScript, React và Node:

| Mục tiêu                                                                                                                  | Lần đầu             | Khi đã làm một lần |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------ |
| Monorepo trống: cả hai app chạy được, lint, format và typecheck đều qua (bước 0–6)                                        | 2–4 giờ             | ~1 giờ             |
| Project mới từ bản copy của repo này (ở trên)                                                                             | ~30–60 phút         | ~20 phút           |
| Toàn bộ app như hiện tại: auth với refresh token, schema và migration Prisma, chat realtime, upload, reaction, seed, test | vài ngày tới 2 tuần | vài ngày           |

Phần lớn thời gian dành cho **xung đột phiên bản và lỗi cấu hình**, không phải gõ code. Ví dụ
ngay trong project này:

- NestJS 12 yêu cầu TypeScript 6, không phải 7.
- pnpm 12 đổi tên một thiết lập (`onlyBuiltDependencies` thành `allowBuilds`).
- TanStack Query đánh dấu deprecated vài chữ ký hàm, chính là cảnh báo bạn gặp.
- Đường dẫn import ESM ở backend phải có đuôi `.js`.

Những thói quen giúp làm nhanh hơn:

- Đọc trang "getting started" **hiện tại** của từng công cụ. Bài blog và câu trả lời của AI lỗi
  thời rất nhanh.
- Thêm **từng công cụ một** và chạy vòng kiểm tra sau mỗi lần. Khi có gì hỏng, bạn biết ngay
  nguyên nhân.
- Giữ một repo chạy tốt, như repo này, để copy cấu hình.

**Có đáng tự làm tay một lần không?** Có. Sau khi tự dựng một bộ khung, bạn sẽ biết từng file
làm gì. Lần sau bạn có thể để công cụ sinh code, template hoặc AI làm, mà vẫn tự sửa được khi
có lỗi.
