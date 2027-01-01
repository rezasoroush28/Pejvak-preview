# Pejvak CMS

`backend-develop` runs the Persian website and RTL editor in one ASP.NET Core 10 application. The homepage template includes the Hero 07 instrument families and defaults. Use the running CMS to view an editorial draft or publication. GitHub Pages serves its own static edition.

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

## Windows PC preview

For a temporary test with sample content only, use one launcher at a time. Both require the SDK and user secrets above, `dotnet restore Pejvak.sln` once and Node.js 24. Never forward the owner port `5196` or Visual Studio port `5186`.

**Manager sharing.** Install the official [Microsoft Dev Tunnels CLI](https://learn.microsoft.com/en-us/azure/developer/dev-tunnels/get-started) at `%LOCALAPPDATA%\Pejvak\devtunnel.exe` and double-click [Share-Pejvak.cmd](Share-Pejvak.cmd).

1. The launcher starts the [PC website](http://127.0.0.1:5196/) and [admin](http://127.0.0.1:5196/admin) **before** checking Microsoft sign-in. Use the exact `http://127.0.0.1:5196/` address, not bare `localhost`. If prompted, leave the terminal open and enter its private device code at [Microsoft device login](https://www.microsoft.com/devicelogin). Approve only your own Dev Tunnels request. If redirected to a `localhost` error, close that tab and try the device page in an InPrivate window. Never share the code. If the code expires, the local site remains available. Stop the running launcher (Ctrl+C, or Stop in Kilo for a tracked process) before reopening `Share-Pejvak.cmd` to retry.
2. Wait for `Public website:`, `Manager:` and `Drafts:`. Microsoft forwards `5197` and `5198` over HTTPS. Both URLs are reachable without a Microsoft account; Pejvak requires its own sign-in for editing and drafts. Only distribute the visitor address publicly. An allocated hostname alone is not a successful check.
3. Sign in as owner at [local admin](http://127.0.0.1:5196/admin), then open [manager access](http://127.0.0.1:5196/admin/manager-access) on this PC. Send the temporary password privately, separately from the manager links. Never share the owner password. The manager can save, preview, restore and publish the shared site but cannot upload files or change media metadata.
4. Keep the PC awake, online and the window open. The launcher requests an eight-hour tunnel expiration; connectivity is not guaranteed. Staff sessions last four hours. Stop with Ctrl+C. Restarting the sharing host changes the manager password, invalidates prior manager sessions and can change the links.

**Visitor-only alternative.** [Start-Pejvak.cmd](Start-Pejvak.cmd) requires the official [cloudflared Windows executable](https://developers.cloudflare.com/tunnel/downloads/) at `%LOCALAPPDATA%\Pejvak\cloudflared.exe`. It does not provide remote editing.

- Both modes use the same [launcher](pc-preview.cjs) to build `PcPreview` and start the [local site](http://127.0.0.1:5196/), [admin](http://127.0.0.1:5196/admin) and [private preview](http://127.0.0.1:5196/preview/). SQLite, `media/`, `lessons/` and `keys/` persist together under `%LOCALAPPDATA%\Pejvak\Mvp`, separate from Visual Studio data. Publication updates the [visitor listener](http://127.0.0.1:5197/) on refresh, not GitHub Pages.
- Only port `5197` goes to a [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Cloudflare terminates HTTPS. Anyone with the URL can view published content and public uploads. Never forward `5196` or `5186`. This is not production hosting.
- Share only the `Public website:` URL printed after the homepage and private-route checks pass. Keep the PC awake, online and the window open. Stop with Ctrl+C or stop the tracked launcher in Kilo if started there. The hostname changes on restart. If the tunnel goes offline, the local site can still work. Stop the launcher before retrying on a network with reliable outbound Cloudflare Tunnel connectivity (HTTP/2, TCP 7844). No inbound port forwarding is needed.
- With the preview stopped and Playwright/Chrome available, run `node tests/pc-preview.cjs` after the PC build. It starts its own disposable SQLite host on the same ports, publishes only to that host and opens no tunnel.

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
- Create and reorder pages and homepage sections. Use ordered page references for children, events and other collections. An empty magazine selection shows the first five visible articles in page order. New articles need a summary, cover and alternative text to publish.
- Add text, media, collections and built-in piano, guitar or setar blocks. Editing the number of lines in an original body switches its text to a simpler layout. The guide, Orff details, secondary phone and address come from the trusted templates.
- Saving creates a whole-site revision. Review **all** pending changes before publishing. A conflict (409) means another version won; retain local edits before reloading. The history view lists the latest 60 revisions. Restore creates a new draft; publish it separately. Renaming a slug does not create a redirect.
- Upload only cleared public material. Approved files are reachable by URL immediately, even before draft publication. Metadata edits are not versioned. Files are immutable and limited to 32 MiB: JPEG, PNG, static WebP, MP3, WAV, M4A and MP4. Format checks are not full decoding, malware scanning or rights review.

## Hero 07 homepage defaults

Fresh databases start with the packaged homepage values and the five instrument families. For an existing database, open **صفحهٔ اصلی → سازها و دوره‌ها → بارگذاری خانواده‌های طرح ۰۷**. This loads the family layout into the draft editor. Staff can add, reorder and hide families or instruments, edit family colors, select course images and choose separate practice links. Use **هویت و نمای آغازین → تماس در پایین صفحه** for the primary phone. A blank number uses the template number.

**بارگذاری پیش‌فرض طرح ۰۷** in the identity view resets the brand, hero and primary phone in the draft editor. Review the draft in **پیش‌نمایش**. Changes appear on the public site after an authorized publisher chooses **انتشار**. Existing snapshots remain readable and there is no database schema migration.

## Free lessons

Fresh sites include [seven starter pages](src/Pejvak.Business/LessonExamples.cs). On an existing site, restart the updated application and open **صفحه‌ها → افزودن نمونه‌ها**. This adds missing examples to the browser draft, skips existing IDs and slugs, and links setar to courses. Save, check `/preview/#free-lessons` and `/preview/instruments/setar/`, then review the entire draft before publishing. Do not delete or reseed the database. These additive snapshot fields need no SQL migration.

Choose **درس** for an interactive lesson or a step-by-step video course. Enter a title, unique slug, summary, cover, alternative text and a visible instrument. Choose single notes, chords (piano/guitar) or video. Add an optional practice hint, up to 64 one-beat notes, chords or rests at 40–160 BPM, or up to 60 titled video steps. Practice may include videos too. Add text and collections for editorial copy and related articles. A lesson can link to a course page or a video course for the same instrument. Visible lessons appear on the associated instrument. In the homepage courses section, order featured lessons or leave the list empty to use the first three visible lessons. The starter listening guides are not song transcriptions. Use original or cleared material only.

**Lesson videos are different from public media.** Use the lesson step upload, not the media library. Only admins can upload approved MP4 clips (32 MiB each, use browser-compatible encoding). [LessonVideos](src/Pejvak.Business/LessonVideos.cs) uses a separate `DataRoot/lessons` library. Preview needs a staff session. Public playback requires a visible published lesson, a two-hour protected URL and the matching same-site browser cookie. Reload for a new URL. Playback supports byte ranges, not adaptive transcoding. This is not DRM or student access control: viewers can retain bytes they receive. Removing a step and republishing prevents further requests for it, not playback of buffered bytes. Uploads persist outside revisions, including unused clips.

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

The browser suite also needs FFmpeg with `libx264` in `PATH` or `QA_FFMPEG` pointing to the executable. It generates a silent MP4 in memory, tests draft and public playback, and simulates importing the new examples into an older site. No real course videos are required.

[Chrome integration suite](tests/cms.cjs): **use only a disposable, newly seeded instance**. It publishes test changes, uploads a file and republishes the initial snapshot. Use Node 22+ with Chrome and `playwright` available to Node. For example, install Playwright in a separate tooling directory and point `NODE_PATH` at its `node_modules`. Set `QA_PORT`, `ADMIN_PASSWORD`, and `EDITOR_PASSWORD` in the test environment to match that instance, then run `node tests/cms.cjs`. Optional `QA_SCREENSHOTS` points to an existing output directory outside the repository. Each repeat needs an empty test database and a fresh media directory.

## CI and releases

Use [the release runbook](deploy/README.md) for development PostgreSQL, GitHub promotion and the VPS receiver.

## Before deployment

- Use Production mode, HTTPS and private managed secrets. At a TLS-terminating reverse proxy, set `TRUSTED_PROXY` (host: `TrustedProxy`) to the one immediate proxy IP as seen by the app. Have the proxy replace client-supplied forwarded headers and set `X-Forwarded-Proto` and `X-Forwarded-For`. Verify secure cookies and login through HTTPS. Do not expose Kestrel directly.
- The two configured logins are not individual staff identity management. Establish account lifecycle, revocation, MFA, auditing and media review before wider access. Protect the key directory at rest. Password changes alone do not revoke existing four-hour cookies.
- Use one app instance for startup migrations. Before upgrades, pause writes, back up PostgreSQL with `pg_dump -Fc` and take a matching protected backup of `/data` including `media`, `lessons` and `keys`. For SQLite stop the app and back up the complete data directory. Keep the matching image/revision. Test restoration into isolated storage and a fresh database with `pg_restore` or the stopped SQLite directory, verify ownership, readiness, login, publications and media before cutover.
- Plan retention and monitor disk usage. Full-site revisions grow with edits; the local library scans metadata and verifies file hashes on open. Revisit these choices before scaling. No production DNS, deployment, enrollment, payment or CRM integration is included.
