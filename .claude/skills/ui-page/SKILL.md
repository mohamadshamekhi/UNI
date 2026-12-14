---
name: ui-page
description: Build or change a page in the portal (apps/web) or panel (apps/backoffice) using the shared UI kit, RTL/Persian conventions and the BFF api client, then check it in the running app.
---

# UI page

1. Load the `ui-ux-pro-max` skill (user's standing rule for UI work) and read `.claude/rules/frontend.md`.
2. Locate the route: portal `apps/web/src/app/[tenant]/…`, panel `apps/backoffice/src/app/t/[slug]/…`. Open the closest existing page and copy its structure (`PageHeader`, `QueryView`, `Table`, `FormDialog`…).
3. Data through `api<T>()` + TanStack Query with a query key that includes the tenant slug; invalidate it after mutations; bodies from explicit fields only.
4. Persian/RTL: logical spacing utilities, `toFaDigits`, `fmtRial`, `fmtDate*`; labels from `@uni/shared/labels`.
5. Loading, empty and error states; toast on success; confirm destructive actions.

## Validate
```bash
pnpm --filter @uni/<web|backoffice> typecheck
pnpm --filter @uni/<web|backoffice> lint
```
Start the servers from `.claude/launch.json` (`api`, then `web` or `backoffice`) with the preview tool, open the page with demo data (`docs/guides/demo-data.md`), check console errors, light and dark mode, and a narrow width. Then run `persian-ui-reviewer` on the changed files.
