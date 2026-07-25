# AGENTS.md

Architecture guide for AI agents (and humans) working in this repository. Read this before editing code.

> Note: `CLAUDE.md` already contains a developer-oriented command reference. This file focuses on architecture, conventions, and **actually-implemented** behavior. The `docs/fips/` and `docs/requirements/` folders are **design specs** — many security features described there (RS256 JWT, httpOnly refresh cookies, helmet, rate limiting) are **not yet implemented**. Trust the code, not the spec docs, when in doubt.

---

## 1. Project Overview

**WE-ERP (training edition)** — Jewelry industry ERP rebuild of a 2016 PHP + Ext JS system. This is a **desensitized training repo** (国金证券 Spec Coding 培训): all customer names, IPs, and phone numbers are placeholders. **Never commit real business data, real credentials, or internal host info.**

- **UI / business terms**: Chinese-first (e.g., 饰品, 入库单, 客商).
- **Code, commits, technical discussion**: English.
- **Default seed login**: `admin / Admin@123` (seed only, not a real credential).

**Tech stack (actual):** pnpm workspace monorepo · NestJS 10 (CommonJS) · React 18 + Vite + Ant Design 5 (ESM) · PostgreSQL 16 · Redis 7 · MinIO (S3) · TypeORM 0.3.x · Jest 30 · TypeScript 5.5 strict.

### Workspace layout (`pnpm-workspace.yaml`)

| Package | Path | Status |
|---|---|---|
| `@we-erp/server` | `apps/server/` | Active — NestJS backend on `:3000` |
| `@we-erp/web` | `apps/web/` | Active — Vite frontend on `:5173` |
| (mini-program) | `apps/miniprogram/` | Taro WeChat app, Phase 3, scaffolding only |
| `@we-erp/shared` | `packages/shared/` | Empty stub, wired for future shared types |
| (POC) | `wechat-crawler-poc/` | Standalone WeChat crawler POC, not part of build |

### Development phases

- **Phase 1 (MVP, done)**: auth, system mgmt, base settings, purchase, inventory, sales, dashboard
- **Phase 2 (in progress)**: full outbound, stocktaking, finance, reports, image management
- **Phase 3 (early)**: WeChat integration, advanced analytics, labels, data import, Taro mini-program

---

## 2. Build & Commands

Root `package.json` scripts proxy to workspaces via `pnpm --filter`.

```bash
# Requires Node >=20, pnpm >=9
pnpm install

# Dev (run both, or individually)
pnpm dev              # server (:3000) + web (:5173) in parallel
pnpm dev:server       # nest start --watch
pnpm dev:web          # vite, proxies /api -> :3000

# Build
pnpm build            # nest build && (tsc -b && vite build)
pnpm build:server
pnpm build:web

# Quality (run from repo root)
pnpm typecheck        # tsc --noEmit in all workspace packages
pnpm lint             # eslint . --ext .ts,.tsx
pnpm lint:fix
pnpm format           # prettier --write
pnpm format:check

# Tests (must be run from apps/server/)
cd apps/server
pnpm test             # jest — *.spec.ts in src/ and test/
pnpm test:watch
pnpm test:cov         # excludes *.module.ts and main.ts

# Database (run from apps/server/)
cd apps/server
pnpm migration:run
pnpm migration:revert
pnpm migration:create src/migrations/MigrationName   # numbered 001-xxx.ts
pnpm seed:run          # ts-node src/seeds/run-seeds.ts

# Infrastructure (only Postgres + Redis + MinIO for local dev)
docker-compose -f docker/docker-compose.dev.yml up -d
docker-compose -f docker/docker-compose.dev.yml down
# Full stack (incl. backend + frontend containers):
docker-compose -f docker/docker-compose.yml up
```

### CI (`.github/workflows/ci.yml`)

Triggers on **`develop`** branch (push + PR). Steps: `pnpm install --frozen-lockfile` → `lint` → `typecheck` → `build`. **CI does not run tests** — run `pnpm test` locally before pushing. PRs target `develop`; `main` is the release branch.

---

## 3. Architecture

### Backend (`apps/server/src/`)

NestJS modular monolith. Each business module is self-contained.

```
src/
  app.module.ts                # imports ConfigModule, TypeOrmModule, all feature modules
  main.ts                      # bootstrap: CORS, global ValidationPipe, listen on PORT (3000)
  config/
    database.config.ts         # TypeORM config (synchronize: true currently enabled — see warning)
    data-source.ts             # separate DataSource for CLI migrations (synchronize: false)
    wechat.config.ts
  common/                      # cross-cutting concerns
    context/request-context.ts # AsyncLocalStorage for request-scoped user/requestId
    decorators/                # @Public, @CurrentUser, @RequirePermissions
    guards/                    # PermissionsGuard
    filters/                   # HttpExceptionFilter, QueryFailedFilter
    interceptors/              # TransformInterceptor (wraps { code, message, data }), Logging
    middleware/                # request-id
    pipes/                     # validation
    redis/redis.module.ts      # @Global REDIS_CLIENT provider (ioredis)
    events/                    # @nestjs/event-emitter wrapper + listeners + retry service
    services/                  # export/import, order-no-generator
    subscribers/               # audit-log TypeORM subscriber
  migrations/                  # 001..026, hand-written, numbered prefix
  modules/
    auth/                      # login/refresh/logout/profile + JwtStrategy + JwtAuthGuard
    system/                    # user / role / permission + entities (org, login-log)
    base/                      # category / style / vendor / warehouse / config / label
    purchase/                  # purchase-order + inbound-order
    inventory/                 # material + stock-log + stock-check
    sale/                      # sale + sale-item + sale-payment + point-event
    outbound/                  # lend / modify / dispose
    finance/                   # payable / receivable / charge / transaction + event handlers
    report/                    # report + print + export
    dashboard/                 # overview + finance/inventory/purchase sub-services
    upload/                    # file + file-relation (MinIO/S3)
    wechat/                    # customer / exchange / policy / mobile-bind / wx-config
  seeds/                       # category, config, label, permission, role, user
```

**Module file convention** (kebab-case files, PascalCase classes):

```
modules/{name}/
  {name}.module.ts
  {feature}/{feature}.controller.ts
  {feature}/{feature}.service.ts
  {feature}/dto/                  # class-validator DTOs
  {feature}/entities/             # TypeORM entities
```

### Request lifecycle (actual implementation)

1. **Request-id middleware** assigns an ID into `RequestContext` (AsyncLocalStorage).
2. **`JwtAuthGuard`** (`AuthGuard('jwt')`) — applied per-controller (NOT global despite FIP-005). Uses `JwtStrategy` which verifies HS256 against `JWT_SECRET`. On success, `request.user = { userId, orgId, roleCode, openid? }`.
3. **`PermissionsGuard`** — checks `@RequirePermissions(...codes)` metadata. **Must be registered both as a module provider AND listed in `@UseGuards(JwtAuthGuard, PermissionsGuard)` on the controller** — the decorator only sets metadata; without the guard in `@UseGuards`, no check runs. `super_admin` short-circuits to `true` without reading Redis (so super_admin still works when Redis is down). For other roles, reads cached permissions from Redis key `user_permissions:{userId}` (JSON array of `{ id, code, name, module, type }`, **not** a Redis SET and **not** an array of strings). Returns `40302 权限不足` if any required code is missing. No required perms ⇒ allows.
4. **Global `ValidationPipe`** (`whitelist`, `forbidNonWhitelisted`, `transform`) — DTOs must use `class-validator` decorators; unknown props are rejected.
5. **`TransformInterceptor`** — wraps every response as `{ code: 200, message: 'success', data }`. If `data` has `{ items, total }`, auto-augments with `page` / `pageSize` (from query string).
6. **`HttpExceptionFilter`** — on error, responds `{ code, message, timestamp, path }`. Business error codes: `40101` (bad credentials), `40102/40103/40104` (token issues), `40301/40302` (authz), `40001` (account locked).
7. **`@CurrentUser()`** param decorator — reads `request.user` set by the JWT strategy. Pass a key (`@CurrentUser('userId')`) to extract one field.

**Skipping auth**: annotate a handler with `@Public()`.

### Auth & token model (actual)

- **Algorithm**: HS256 with shared `JWT_SECRET` (env var). **Not** RS256; the FIP-005 doc describes the future design.
- **Access token**: 15m (configurable via `JWT_ACCESS_EXPIRY`).
- **Refresh token**: 7d (`JWT_REFRESH_EXPIRY`), carries a `jti` (uuid v4). Stored in Redis at `refresh_token:{userId}:{jti}` with TTL = 7d.
- **FIFO eviction**: max 5 active refresh tokens per user; oldest is dropped on the 6th login.
- **Blacklist**: logout / password change sets `token_blacklist:{jti}` with remaining TTL; checked in `JwtStrategy` and on refresh.
- **Permission cache**: `user_permissions:{userId}` (JSON array of `{ id, code, name, module, type }`). Cleared on logout and on role/permission change.
- **Account lockout**: tracked on `UserEntity` columns `loginFailCount` + `lockedUntil` (NOT Redis, despite FIP-005). 5 consecutive failures → 30-minute lock.
- **Password hashing**: bcrypt (default salt rounds from the `bcrypt` lib).

### Frontend (`apps/web/src/`)

React 18 SPA, Ant Design 5, React Router 6, Zustand for state, Axios for HTTP.

```
src/
  main.tsx / App.tsx
  router/routes.tsx              # route table, meta.permission for route-level gating
  layouts/BasicLayout.tsx        # collapsible sidebar, dynamic menu, breadcrumbs, mobile drawer
  layouts/AuthGuard.tsx          # redirects to /login when not authed, loads profile
  stores/authStore.ts            # Zustand: token, user, permissions, hasPermission / hasAnyPermission
  services/request.ts            # Axios instance + 401 refresh-token queue
  services/*.service.ts          # plain exported functions per domain (e.g. export function login)
  pages/{module}/                # one dir per module; list + Modal forms; permission-gated actions
  components/                    # shared: BarcodeScanner, ImageUpload, StatusTag, ExportButton, ...
  hooks/                         # useDeviceDetect, useExport, useImport, useSwipeGesture
  types/                         # auth, base, system
  styles/                        # mobile.css, responsive.css
```

**Auth flow (frontend)**:
- `authStore.login()` calls `authService.login()` → stores `accessToken` in memory (Zustand, **not** localStorage).
- `services/request.ts` interceptor: on 401, queues the failed request, calls `POST /auth/refresh` with `withCredentials: true`, retries the queue with the new token. On refresh failure → `logout()` + redirect to `/login`.
- `AuthGuard` checks `isAuthenticated`; if false, redirects to `/login`.
- Route guards use `meta.permission`; `hasPermission(code)` / `hasAnyPermission(codes[])` in `authStore` short-circuit to `true` if the user has role `super_admin`.
- Vite dev proxy: `/api` → `http://localhost:3000`. API base prefix is `/api/v1` (`VITE_API_BASE_URL`).

### Cross-cutting: events

`@nestjs/event-emitter` with `wildcard: true`, `delimiter: '.'`. Listeners in `common/events/listeners/` (payable, receivable) and `modules/finance/event-handlers/`. `EventRetryService` provides retry semantics. Use domain events for cross-module side effects (e.g., sale confirmed → receivable created).

---

## 4. Code Style

Enforced by ESLint (`.eslintrc.cjs`) + Prettier (`.prettierrc`) + TypeScript strict (`tsconfig.base.json`).

### Prettier

Single quotes · semicolons · trailing commas (`all`) · `printWidth: 100` · `tabWidth: 2` · `arrowParens: always` · `endOfLine: lf`.

### ESLint rules that matter

- `@typescript-eslint/recommended` + `eslint:recommended` + `prettier` (no formatting conflicts).
- **`import/order`** (warn): groups `builtin → external → internal → parent → sibling → index → type`, **no blank lines between groups**, alphabetized ascending case-insensitive. Fix with `pnpm lint:fix`.
- **`@typescript-eslint/no-unused-vars`** (warn): prefix unused args with `_`.
- **`@typescript-eslint/no-explicit-any`** (warn): avoid; unavoidable cases in DB/entity layers exist but should not spread.
- `explicit-function-return-type`: off.

### TypeScript

`strict: true`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `isolatedModules`. Path alias **`@/*` → `src/*`** in both `apps/server` and `apps/web`.

### Naming conventions

| Artifact | Convention | Example |
|---|---|---|
| Files | kebab-case | `purchase-order.service.ts` |
| Classes | PascalCase | `PurchaseOrderService` |
| Entities | PascalCase + `Entity` suffix | `PurchaseOrderEntity` |
| DB tables | snake_case + module prefix | `purchase_orders`, `sys_users`, `base_warehouses`, `inventory_materials`, `sale_orders`, `wx_exchanges` |
| DB columns | snake_case | `material_code`, `big_cate_id`, `created_at` |
| TS entity props | camelCase | `materialCode`, `bigCateId` |
| FK columns | `{singular_table}_id` | `warehouse_id`, `vendor_id` |
| Timestamps | `*_at` (`created_at`, `updated_at`, `deleted_at`) | auto-managed by TypeORM |
| Booleans | `is_*` / `has_*` | `is_active`, `has_verified` |
| Permission codes | `module:action[:resource]`; **report uses three-segment with hyphenated sub-resource** | `purchase:order:create`, `sale:view`, `report:sales-detail:view`, `report:inventory-summary:view` |

> **Permission code shape**: most modules use `module:action[:resource]` (e.g. `purchase:order:create`). The `report` module is an exception — it uses a **three-segment** form `report:<hyphenated-sub-resource>:<action>` (e.g. `report:sales-detail:view`, `report:cashflow:view`) so a single `report:` prefix does not collide with the legacy four-segment `report:sales:detail` form. When seeding new report permissions or aligning routes, follow the three-segment convention.

### Entity mapping rules (see `docs/database-naming-rules.md`)

```ts
@Entity('inventory_materials')        // snake_case table name with module prefix
export class MaterialEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'big_cate_id', type: 'uuid' })   // explicit snake_case column name
  bigCateId!: string;

  @ManyToOne(() => CategoryEntity, { createForeignKeyConstraints: false }) // ⚠ always false
  @JoinColumn({ name: 'big_cate_id' })
  bigCate!: CategoryEntity;
}
```

- **Always use `createForeignKeyConstraints: false`** on `@ManyToOne`/`@OneToOne` to avoid TypeORM re-creating FK constraints; FKs are managed manually in migrations.
- Do **not** declare both `@Column({ name: 'x_id' })` and `@JoinColumn({ name: 'x_id' })` for the same column — this creates duplicate columns (see migration `025-fix-column-naming.ts` for the cleanup of historical occurrences).
- All entities: UUID PKs, `@CreateDateColumn`, `@UpdateDateColumn`, soft delete via `@DeleteDateColumn`.
- **⚠ `synchronize: true` is currently enabled in `database.config.ts:73`** (comment: "临时启用同步进行初始化"). The `data-source.ts` CLI DataSource has `synchronize: false`. Do not rely on `synchronize` for schema changes in shared environments — write a numbered migration.

### Commit style (from `git log`)

Conventional Commits: `type(scope): subject` — e.g., `feat(crm): add WeChat chat crawler POC`, `fix(deploy): fix one-click deploy script`, `docs(readme): add Spec Coding training banner`. Common types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`.

---

## 5. Testing

### Framework

Jest 30 + ts-jest (`apps/server/jest.config.ts`). Run from `apps/server/`. Node env. Path alias `@/*` is mapped in tests.

### Where tests live

```
apps/server/
  src/...                         # co-located *.spec.ts allowed but uncommon
  test/
    modules/{module}/             # unit + light integration tests, mocked repos
    e2e/                          # multi-service flow tests (still mocked DB/Redis)
    regression/phase1.spec.ts     # phase-1 regression suite
```

### Conventions (verified from `test/modules/sale/sale.service.spec.ts`, `test/e2e/auth-flow.e2e.spec.ts`)

- File suffix: `*.spec.ts`. Service flow tests: `{name}.service.spec.ts` or `{name}-flow.spec.ts`. Multi-step flows: `{name}.flow.spec.ts`.
- **Mock everything external**: `Repository` (jest.Mocked with manual impls), `Redis`, `ConfigService`, `DataSource`/`QueryRunner`/`EntityManager`, `EventEmitter2`, `bcrypt`. Tests are unit-style; no real DB/Redis is spun up.
- Construct the service manually with `new Service(...)` after building mocks; do not bootstrap NestJS.
- Use TypeScript path alias `@/...` for imports (matches `moduleNameMapper`).
- `beforeEach`: `jest.clearAllMocks()`. Provide `createQueryBuilder` chain stubs (`where`, `andWhere`, `leftJoin`, `getMany`, …) as needed.
- Transactional code paths: stub `DataSource.createQueryRunner()` returning a mock `queryRunner` with `connect/startTransaction/commitTransaction/rollbackTransaction/release` and a `manager` exposing `findOne/save/update/find/createQueryBuilder`.
- `bcrypt` is mocked at the top of auth tests: `jest.mock('bcrypt', () => ({ hashSync, compare, hash }))`.

### Coverage

`pnpm test:cov` collects from `src/**/*.(t|j)s`, **excluding** `*.module.ts` and `main.ts`. Output in `apps/server/coverage/`.

### Frontend

No test runner configured for `apps/web` (no Jest/Vitest in `apps/web/package.json`). Do not assume frontend tests exist; if asked to test frontend code, raise the gap rather than fabricate.

---

## 6. Security

This is a **desensitized training repo**, not production. The actual security surface:

### Implemented

- **bcrypt** password hashing (libs default cost).
- **JWT** (HS256) with shared `JWT_SECRET`. Access 15m, refresh 7d. Refresh tokens tracked in Redis with FIFO (max 5 per user) and a blacklist on logout.
- **Account lockout**: 5 failed logins → 30-min lock, persisted on `UserEntity` (`loginFailCount`, `lockedUntil`).
- **ValidationPipe** globally: `whitelist` + `forbidNonWhitelisted` + `transform`. All request bodies must conform to a `class-validator` DTO.
- **RBAC**: `@RequirePermissions(codes...)` + `PermissionsGuard`. Permission codes follow `module:action[:resource]`. `super_admin` role bypasses checks (frontend short-circuits; backend guard sees the cached permission set).
- **TypeORM parameterized queries** — never interpolate user input into `QueryBuilder` raw strings. Use `:param` bindings.
- **CORS**: single origin from `CORS_ORIGIN` env (default `http://localhost:5173`), `credentials: true`.
- **Audit logging**: `audit-log.subscriber.ts` (TypeORM `@EventSubscriber()`) records entity changes to stdout as `AUDIT_LOG` JSON lines for `UserEntity`, `RoleEntity`, `PermissionEntity`, `WarehouseEntity`. `LoginLogEntity` records login attempts (success/fail + reason). The subscriber requires **three wiring points to actually fire**: (1) `subscribers` glob in `database.config.ts` `getDatabaseConfig` and `dataSourceOptions` — without it TypeORM's DataSource won't recognize the subscriber class and `afterInsert`/`afterUpdate`/`afterSoftRemove` never fire; (2) `RequestIdMiddleware` registered in `AppModule.configure()` so `RequestContext` (AsyncLocalStorage) is initialized; (3) `RequestContext.setCurrentUser()` called in `JwtStrategy.validate()` so `getUserId()` returns the actor. Missing any of the three silently disables audit logging.
- **File uploads**: routed through `UploadModule` to MinIO/S3 (see `S3_*` env). Validate MIME/extension at the boundary.

### Not yet implemented (described in `docs/fips/fip-005-security.md` as design only)

- RS256 / asymmetric JWT signing (currently HS256 shared secret).
- httpOnly + Secure + SameSite cookie for refresh token (frontend currently stores `accessToken` in memory; refresh goes via `withCredentials`).
- `helmet` security headers, explicit CSP.
- Rate limiting / `ThrottleGuard`.
- Field-level data scope (`DataScopeInterceptor` from FIP-005 is not in the codebase).
- Password history / forced password change on first login.
- `HTTPS` redirect / TLS config at the app layer (expected at reverse proxy).

### Hard rules when editing

- **Never log secrets, tokens, or password hashes.** The `LoggingInterceptor` logs requests — extend it carefully.
- **Never disable `whitelist`/`forbidNonWhitelisted`** on the global `ValidationPipe` to make a request "work".
- **Never set `JWT_SECRET` to a real value in a commit.** Keep `.env` out of git (already in `.gitignore`).
- **Never use `synchronize: true` as a substitute for a migration** on shared environments. Add a numbered migration in `apps/server/src/migrations/`.
- **Never commit real customer data** — this is a training repo. Use the seed data or generate fixtures.
- When adding a new endpoint, apply `@RequirePermissions(...)` with an existing or new permission code (and seed the code in `apps/server/src/seeds/permission.seeds.ts`).

---

## 7. Configuration

### Environment

Copy `.env.example` → `.env` at repo root. `ConfigModule` loads `.env.local` first, then `.env` (`apps/server/src/app.module.ts`). All env access goes through `ConfigService.get(...)`.

| Var | Default | Purpose |
|---|---|---|
| `DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE` | `localhost` / `5432` / `postgres` / `postgres` / `we_erp` | PostgreSQL |
| `DB_LOGGING` | `false` | Set `true` to print SQL |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB` | `localhost` / `6379` / — / `0` | Redis (ioredis) |
| `JWT_SECRET` | `your-jwt-secret-change-in-production` | HS256 sign key — **override in `.env`** |
| `JWT_ACCESS_EXPIRY` / `JWT_REFRESH_EXPIRY` | `15m` / `7d` | Token TTLs |
| `S3_ENDPOINT` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` / `S3_BUCKET` / `S3_PUBLIC_ENDPOINT` | MinIO defaults | Object storage for uploads |
| `MINIO_API_PORT` / `MINIO_CONSOLE_PORT` | `9000` / `9001` | Docker only |
| `PORT` | `3000` | Backend listen port |
| `FRONTEND_PORT` | `5173` | Docker only |
| `CORS_ORIGIN` | `http://localhost:5173` | Single allowed origin |
| `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | Frontend API base (Vite) |

### Database

PostgreSQL 16. Entities are auto-discovered from `modules/**/*.entity{.ts,.js}`. Subscribers are auto-discovered from `common/subscribers/*.subscriber{.ts,.js}` (configured in both `getDatabaseConfig` and `dataSourceOptions`). Migrations live in `apps/server/src/migrations/` and are **hand-written**, numbered `NNN-name.ts` (currently `001`–`026`). The migration list is hardcoded in `config/database.config.ts` — when adding one, **append it to both** the `migrations` array in `getDatabaseConfig` and the `dataSourceOptions` in the same file.

⚠ `getDatabaseConfig` sets `synchronize: true` (dev convenience). The CLI DataSource (`data-source.ts`, used by `migration:run`/`revert`) correctly sets `synchronize: false`. Do not introduce schema changes that depend on `synchronize`.

### Docker

- `docker/docker-compose.dev.yml` — **infrastructure only** (Postgres, Redis, MinIO). Use this for local dev so you can run backend/frontend directly with `pnpm dev`.
- `docker/docker-compose.yml` — full stack (adds `backend` and `frontend` containers built from `Dockerfile.backend` / `Dockerfile.frontend`). Source is bind-mounted for hot reload.
- `docker/deploy.sh` — one-click deploy script for a clean environment.
- `docker/init-postgres.sh` / `docker/init-minio.sh` — first-boot init scripts.

### Vite

`apps/web/vite.config.ts`: React plugin, `@` → `src`, dev server on `0.0.0.0:5173`, `/api` proxied to `http://localhost:3000`.

---

## 8. Key Domain Concepts (for context when editing business logic)

- **Material (饰品)** — core inventory entity. Lifecycle: 采购入库 → 在库 → 销售出库 / 借出 / 改款 / 处置. Encoding `[大类]-[小类]-[流水号]`.
- **Category (分类)** — two-level tree (大类 / 小类); 16 major categories (珍珠, 钻石, 翡翠, 足金, …).
- **Vendor (客商)** — jewelry-specific body measurements (手寸, 耳距).
- **Inbound order (入库单)** — the most complex form (~32 fields).
- **Permissions**: codes like `purchase:order:create`, `sale:view`. Seeded via `apps/server/src/seeds/permission.seeds.ts`.
- **WeChat module** — customer-facing: 积分兑换 (exchange), 电子保单 (policy), 绑定手机 (mobile-bind). Login via WeChat `openid` flows through the same `JwtStrategy` with `openid` in payload.

---

## 9. Documentation map

- `CLAUDE.md` — concise command reference (read alongside this file).
- `README.md` — repo intro, training context.
- `docs/erp-modules.md` — 43 legacy module walkthrough.
- `docs/erp-data-model.md` — entity relationships + field definitions.
- `docs/erp-new-design.md` — full new-system design.
- `docs/erp-gap-analysis.md` — gap analysis old vs new.
- `docs/database-naming-rules.md` — authoritative DB naming rules (section 4 above summarizes).
- `docs/naming-rules/{api,database,frontend}-naming.md` — per-layer naming.
- `docs/fips/fip-005-security.md` — **security design spec** (aspirational; see section 6 above for what is actually implemented).
- `docs/fips/fip-001..007-*.md` — other design FIPs (database, API, frontend, backend, security, devops, migration).
- `docs/requirements/` — business / architecture / analytics requirements.
- `docs/tasks/phase-{1,2,3}-tasks.md` — phase task breakdowns.
- `docs/training-agenda.md` + `docs/training/` — Spec/Vibe Coding training material.
- `docs/screenshots/` — 47 legacy-system screenshots.
- `RELEASE_NOTES_PHASE3.md` — phase-3 release notes.
