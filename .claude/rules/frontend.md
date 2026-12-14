---
paths:
  - "apps/web/src/**"
  - "apps/backoffice/src/**"
  - "packages/shared/src/**"
---

# Frontends (Next.js 16 portal + panel, shared UI)

- **Next 16 differs from older versions** — read `apps/<app>/AGENTS.md` and `node_modules/next/dist/docs/` before using an unfamiliar API.
- **Data:** call the API only through `api<T>(path, { tenant, method, body, query })` from `@uni/shared/api` inside TanStack Query; the browser talks to the Next BFF (`/api/proxy/v1/*`), never to the API host directly. Tokens stay in httpOnly cookies (`@uni/shared/bff/*`).
- **States:** render queries with `QueryView` from `@uni/shared/ui/states`; `isEmpty` is a function `(data) => boolean`.
- **Toasts:** `const toast = useToast(); toast("…")` — the hook returns a function.
- **Persian/RTL:** layout is RTL — use logical utilities (`ms-/me-`, `ps-/pe-`, `start-/end-`), not `left/right`. Digits via `toFaDigits`, money via `fmtRial`, dates via `fmtDate`/`fmtDateTime` (`@uni/shared/format`) or `jalali.ts`; time zone `Asia/Tehran`.
- **Reuse before adding:** shared components live in `packages/shared/src/ui/*` (`Button`, `Field`, `Input`, `Select`, `FormDialog`, `Badge`, `PageHeader`, `Table`…); labels/enums in `@uni/shared/labels`; types in `@uni/shared/types`.
- **Forms posting to the API** send only the fields the endpoint accepts (unknown fields are a 400) — build the body from explicit fields, never spread a fetched object.
- Styling is Tailwind 4 with the theme tokens in `packages/shared/src/styles.css`; keep dark mode working.
- Check: `pnpm --filter @uni/<web|backoffice> lint` and `typecheck`, then look at it in the running app.
