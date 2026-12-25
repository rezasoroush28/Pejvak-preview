# Pejvak CMS

`backend-develop` runs the Persian website and RTL editor in one ASP.NET Core 10 application. The existing HTML, styles, fonts, images and scripts are the Pejvak 06 template set. Opening `index.html` directly or visiting GitHub Pages shows the static edition, **not** CMS publications.

## Visual Studio and SQLite

1. Install Visual Studio 2026 with **ASP.NET and web development** and the .NET 10 SDK. Visual Studio 2022 does not support targeting `net10.0`.
2. Open [Pejvak.sln](Pejvak.sln). Set `Pejvak.Web` as the startup project and select its project launch profile.
3. Right-click `Pejvak.Web` and choose **Manage User Secrets**. Set the JSON key `Admin:Password` to a private random value of at least 14 characters. Optionally set `Editor:Password` to a different random value of at least 14 characters. No default passwords are provided. Restart after changing secrets.
4. Press F5. Sign in at [management](http://127.0.0.1:5186/admin) as `admin` or `editor`. Open the [published site](http://127.0.0.1:5186/) separately. Without an admin password the development site still renders, but admin sign-in stays disabled.

The .NET CLI also works from the repository root. With private values already supplied in the current shell as `Admin__Password` and optionally `Editor__Password`, or via user secrets:

```powershell
dotnet build Pejvak.sln -c Release -warnaserror
dotnet run --project src/Pejvak.Web -c Release --no-build
```

SQLite, uploaded media and cookie protection keys default to `src/Pejvak.Web/App_Data` under the launch profile. Set `DataRoot` to a private absolute directory outside the checkout and any sync folder for real content. Set `ConnectionStrings__Site` to an Npgsql connection string to use PostgreSQL instead. Changing providers does not transfer existing data.

## Docker Compose

Use Linux containers and Compose v2. In an untracked `.env` beside [compose.yaml](compose.yaml), use the keys in [.env.example](.env.example). Set separate random `POSTGRES_PASSWORD` and `ADMIN_PASSWORD` values; `EDITOR_PASSWORD` is optional. Use `PEJVAK_ENVIRONMENT=Development` **only** for local HTTP. Stop the CLI host first or set a different `PEJVAK_PORT`.

```sh
docker compose config -q
docker compose up --build --wait
docker compose ps
docker compose logs --tail 60 web
```

Visit `/health/live` and `/health/ready` on `http://127.0.0.1:5186` (or the chosen port) before opening `/admin`. Compose waits for PostgreSQL 17; the web process may still be migrating when Compose returns. The application runs as a non-root user. Only the web port is published, on loopback. `docker compose down` preserves `database` and `site-data`; **do not use `-v` on data you need**. Changing the environment variable alone does not rotate an initialized PostgreSQL password.

## Editorial workflow

- `editor` can manage content, save the shared draft, preview and restore revisions. `admin` can also publish, upload and edit media metadata. `/preview/` is private; the public site reads the last publication. Hidden pages return 404 even at their `index.html` aliases.
- Configure the identity, logo, fonts, colors, opening style and height. Edit the menu and buttons separately. Targets include home sections, internal pages, HTTPS and telephone links.
- Create and reorder pages and homepage sections. Use ordered page references for courses, children, events and other collections. An empty magazine selection shows the first five visible articles in page order. New articles need a summary, cover and alternative text to publish.
- Add text, media, collections and built-in piano or guitar blocks. No script uploads. Editing the number of lines in an original body switches its text to a simpler layout. Some structural content, including footer contacts, guide and Orff details, is still part of the trusted templates.
- Saving creates a whole-site revision. Review **all** pending changes before publishing. A conflict (409) means another version won; retain local edits before reloading. The history view lists the latest 60 revisions. Restore creates a new draft; publish it separately. Renaming a slug does not create a redirect.
- Upload only cleared public material. Approved files are reachable by URL immediately, even before draft publication. Metadata edits are not versioned. Files are immutable and limited to 32 MiB: JPEG, PNG, static WebP, MP3, WAV, M4A and MP4. Format checks are not full decoding, malware scanning or rights review.

## Project boundaries

| Project | Responsibility |
| --- | --- |
| [Web](src/Pejvak.Web/Program.cs) | Startup, providers, middleware, health and packaging |
| [Business](src/Pejvak.Business) | Minimal APIs, staff sessions, EF Core revisions, AngleSharp server rendering and a vanilla JS editor |
| [Storage](src/Pejvak.Storage) | `IMediaLibrary`, GUID-based URLs, metadata, signature checks and integrity verification |
| [Crm](src/Pejvak.Crm) | Reserved, disabled module. No user interface, routes or persistence yet |

Startup applies migrations and seeds a publication only when the database is empty. The server reads packaged templates on subsequent renders, not the repository as an unrestricted web root. Preserve their structure when changing templates. If upgrading from a build that flattened `Edition` directories, clean and rebuild before starting.

## Verification

Run `dotnet run --project tests/Pejvak.Storage.Tests -c Release` for the executable storage suite. It does not use a test adapter.

[Chrome integration suite](tests/cms.cjs): **use only a disposable, newly seeded instance**. It publishes test changes, uploads a file and republishes the initial snapshot. Use Node 22+ with Chrome and `playwright` available to Node. For example, install Playwright in a separate tooling directory and point `NODE_PATH` at its `node_modules`. Set `QA_PORT`, `ADMIN_PASSWORD`, and `EDITOR_PASSWORD` in the test environment to match that instance, then run `node tests/cms.cjs`. Optional `QA_SCREENSHOTS` points to an existing output directory outside the repository. Each repeat needs an empty test database and a fresh media directory.

## Before deployment

- Use Production mode, HTTPS and private managed secrets. At a TLS-terminating reverse proxy, set `TRUSTED_PROXY` (host: `TrustedProxy`) to the one immediate proxy IP as seen by the app. Have the proxy replace client-supplied forwarded headers and set `X-Forwarded-Proto` and `X-Forwarded-For`. Verify secure cookies and login through HTTPS. Do not expose Kestrel directly.
- The two configured logins are not individual staff identity management. Establish account lifecycle, revocation, MFA, auditing and media review before wider access. Protect the key directory at rest. Password changes alone do not revoke existing four-hour cookies.
- Use one app instance for startup migrations. Before upgrades, pause writes, back up PostgreSQL with `pg_dump -Fc` and take a matching protected backup of `/data` including `media` and `keys`. For SQLite stop the app and back up the complete data directory. Keep the matching image/revision. Test restoration into isolated storage and a fresh database with `pg_restore` or the stopped SQLite directory, verify ownership, readiness, login, publications and media before cutover.
- Plan retention and monitor disk usage. Full-site revisions grow with edits; the local library scans metadata and verifies file hashes on open. Revisit these choices before scaling. No production DNS, deployment, enrollment, payment or CRM integration is included.
