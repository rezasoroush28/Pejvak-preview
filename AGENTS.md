# Pejvak CMS contributor instructions

Backend and DevOps work skips UX and SEO critique and their paired PDFs. Follow [D19](../knowledge/worker-workspace/AGENTS.md#decision-reviews-d19) only for an explicitly requested critique or a separately scoped decision affecting public experience, content or search. Keep private reviews outside the deployable checkout.

For admin or public-experience work that crosses the CMS API, start Codex from the Pejvak project root and use [pejvak_cms_integrator](../.codex/agents/pejvak_cms_integrator.toml) with the [module design](../knowledge/worker-workspace/CMS-MODULES.md). Keep ordinary backend work with the backend owner.

This checkout hosts the Pejvak 06 website and Persian RTL editor in one ASP.NET Core application. Start with [README.md](README.md) and `git status --short --branch` here. The CMS branch is `backend-develop`. The static preview on `main` cannot run the CMS. Do not switch branches, publish content, push or deploy as part of local setup.

## Find the right code

| Change | Start here | Preserve |
| --- | --- | --- |
| Host, provider, health, packaging | [Program.cs](src/Pejvak.Web/Program.cs), [Web project](src/Pejvak.Web/Pejvak.Web.csproj) | One composition root; keep packaged `Edition` subdirectories distinct. |
| CMS data and writes | [Content](src/Pejvak.Business/Content.cs), [rules](src/Pejvak.Business/SiteRules.cs), [publishing](src/Pejvak.Business/Publishing.cs) | Stable IDs, ordered references, server validation and readable historical documents. |
| Staff and editor | [Staff](src/Pejvak.Business/Staff.cs), [Admin API](src/Pejvak.Business/AdminApi.cs), [editor](src/Pejvak.Business/Admin) | Keep API and vanilla JS in sync. Enforce roles and antiforgery on the server, not just in the UI. |
| Public site and preview | [Routes](src/Pejvak.Business/Website.cs), [renderer and seed](src/Pejvak.Business/Public) | AngleSharp depends on trusted template structure. Keep asset routes allowlisted, preview private and public discovery anonymous. |
| Media | [IMediaLibrary](src/Pejvak.Storage/IMediaLibrary.cs), [storage](src/Pejvak.Storage/LocalMediaLibrary.cs) | Keep Storage independent of CMS types. Preserve file limits, signature and integrity checks. |

[CRM](src/Pejvak.Crm/CrmModule.cs) is disabled, not a working service. Do not infer enrollment, finance, student records, relational staff accounts or CRM tables from planning examples. Use natural Persian and RTL for user-facing text. Retain the solid idle hero (`#0C1B1B`); color appears only on interaction or sounding notes. Keep courses accessible without playing.

## Local work and credentials

- Open [Pejvak.sln](Pejvak.sln) in Visual Studio 2026 with the web workload. Run `Pejvak.Web` with its [Development profile](src/Pejvak.Web/Properties/launchSettings.json). [Directory.Build.props](Directory.Build.props) targets `net10.0` even when the CLI selects a newer SDK.
- Default host: `http://127.0.0.1:5186`. Check `/health/live` for the process and `/health/ready` for database connectivity. Neither proves staff sign-in. A setup hint at `/admin/login` means the admin credential was not loaded as valid at startup, not a missing database row.
- Credentials come from configuration, not EF. The owner sets `Admin:Password` in **Pejvak.Web > Manage User Secrets** (environment: `Admin__Password`), nonblank and at least 14 characters. Optional `Editor:Password` must be distinct and meet the same rule. Fully restart after changes. Never request, print, commit or reuse private values. Do not weaken validation to fix local setup.
- Both roles can save, preview and restore. Only `admin` can upload or edit media metadata. Publishing is owner-only except for the temporary manager on port `5198` in [PC sharing mode](README.md#windows-pc-preview). Keep `5197` visitor-only and never tunnel `5196` or `5186`. Preserve login throttling, four-hour cookies and `X-CSRF` checks for API writes.

## Protect persisted data

- Without `ConnectionStrings:Site`, SQLite uses `site.db` under `DataRoot` (default `src/Pejvak.Web/App_Data` with the project profile). `ConnectionStrings__Site` selects PostgreSQL; [Compose](compose.yaml) uses PostgreSQL 17. Switching providers or paths does **not** copy content. Keep real data outside source control and sync folders.
- Startup applies [EF migrations](src/Pejvak.Business/Migrations) and seeds only when `Revisions` is empty. Do not delete a database or volume to refresh templates. Add forward migrations for schema changes. For JSON shape changes, test loading and restoring existing snapshots; a successful SQL migration alone is not enough.
- Each save, restore or publish appends a whole-site revision. Preview reads the latest version; public rendering reads the latest `publish`. Restore creates a draft, not a rollback of public content. Publishing includes everyone's pending edits. Keep stale writes at `409`, validation failures at `422` and write responses bounded to the submitted version plus one.
- Ordinary media uploads are public immediately. [Lesson videos](README.md#free-lessons) use a separate keyed storage library: never expose them via `/media`, static serving or the public catalog. Files are outside revision history. Protect `media/`, `lessons/` and `keys/` with the matching database. Follow the [backup and restore guidance](README.md#before-deployment) before upgrades. Do not remove persistent volumes or run migrations against user data for experiments.

## Verify the affected behavior

From this checkout, build with `dotnet build Pejvak.sln -c Release -warnaserror`. Run `dotnet run --project tests/Pejvak.Storage.Tests -c Release` for storage changes; it is an executable, not a `dotnet test` suite.

**[Browser tests](tests/cms.cjs) publish and upload.** Use only a newly seeded disposable host, a separate port, fresh data directory, isolated credentials and a fresh database. For Compose use a distinct project and volumes. Confirm the target before running the [test instructions](README.md#verification). Never point this suite at the owner's Visual Studio session.

For persistence changes, check both SQLite and PostgreSQL, fresh start and upgrade, stale edits, draft/public separation, restore, and media after restart. For UI changes check Persian RTL at 320, 390 and 1440 px, keyboard and touch. Report what ran, which provider was used and what remains unverified.
