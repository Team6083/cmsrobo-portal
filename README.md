# cmsrobo-portal

The team portal: a home page that links to the team's services, as a single-page app built with React Router (SPA mode), Vite and Chakra UI v3 with the team theme from `@team6083/ui`. It is served from Cloudflare Workers: static files from Workers static assets, and the services and news from the portal's own content API in the same Worker, backed by D1 ([docs/content-api.md](docs/content-api.md)).

## Development

Requires the Node version in `package.json` `engines`.

```bash
npm install
cp config.example.json config.local.json   # edit to match your environment
npm run dev
```

The app reads its settings from `/config.json` at start-up. In development, `npm run dev` serves `config.local.json` (not committed) at that path. See [docs/configuration.md](docs/configuration.md). `npm run typecheck` also writes the generated types that editors need (not committed); run it once after cloning and after updating `wrangler`. For the services and news, also run the Worker with `npm run dev:api` ([docs/content-api.md](docs/content-api.md#development)).

## Building

```bash
APP_CONFIG="$(cat config.local.json)" npm run build:cloudflare
```

- The build embeds its commit and writes it to `version.json`, so open pages can tell when a newer version is deployed. The commit is `VITE_APP_COMMIT`, else `WORKERS_CI_COMMIT_SHA` (set by Cloudflare Workers Builds), else `git rev-parse HEAD`; a production build without one fails. The footer shows the version from `VITE_APP_VERSION`, else from a `vX.Y.Z` tag on the built commit (Workers Builds clones without tags, so there it asks `origin` with `git ls-remote`), else the commit. See `scripts/build-env.ts`.
- `scripts/write-config.mjs` runs after the build. It validates `APP_CONFIG` and writes `build/client/config.json`, `build/client/_headers` (CSP, security headers, caching) and `wrangler.jsonc`. An invalid `APP_CONFIG` fails the build. Without `APP_CONFIG`, no `config.json` is written and the deployer provides one, except on Workers Builds, where a missing `APP_CONFIG` fails the build.
- `write-config.mjs` also writes `build/client/manifest.webmanifest`, the web app manifest that makes the portal installable, named `Portal · <orgName>` from `APP_CONFIG` and scoped to `VITE_BASE_PATH`. See [Installing as an app](#installing-as-an-app).
- `wrangler.jsonc` is generated and not committed. To change the Workers compatibility date, edit `COMPATIBILITY_DATE` in `scripts/wrangler-config.mjs`, update `wrangler.example.toml`, run `npm run typecheck` and test.
- `APP_CONFIG` holds deployment settings only. Workers Builds caps a build variable at 5 KB, which is why the services and news moved to D1.

## Deployment

Cloudflare Workers Builds deploys the `release` branch; GitHub holds no Cloudflare credentials. Publishing a GitHub Release with a new tag `vX.Y.Z` (strict semver) starts `.github/workflows/release.yml`, which checks the tag and force-moves `release` to the tagged commit. Cloudflare then builds that commit and runs `npm run deploy`, which applies the D1 migrations and runs `wrangler deploy`. The Worker serves `build/client` with SPA fallback (`not_found_handling = "single-page-application"`) and runs its own code only for `/api/*`. Pre-releases leave `release` alone. To redeploy, retry the latest build in the Cloudflare dashboard. Don't push to `release` by hand, and don't create branches named `release/...`: they cannot coexist with `release`.

Set up the Worker once in Cloudflare (Workers & Pages → Create → Import a repository, or the Worker → Settings → Build):

| Setting | Value |
| --- | --- |
| Git repository | `Team6083/cmsrobo-portal` |
| Production branch | `release` |
| Builds for non-production branches | On (Settings → Build → Branch control → Enable Preview Builds) |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npm run deploy` |
| Preview command | `npm run deploy:preview` |
| Root directory | `/` |
| API token (Settings → Build → API token) | A user API token that can also edit D1: `npm run deploy` and `npm run deploy:preview` migrate it, and the token Workers Builds creates itself has no D1 permission |
| Build variable `APP_CONFIG` (secret) | The whole `config.json` ([docs/configuration.md](docs/configuration.md)) |
| Build variable `D1_DATABASE_ID` | The production D1 database; the Preview build variables name a second one, shared by every Preview ([docs/configuration.md](docs/configuration.md#build-time-environment-variables)) |
| Build variable `OIDC_AUDIENCE` | The content API's client ID in Keycloak, e.g. `portal-api` ([docs/keycloak.md](docs/keycloak.md#content-api)) |
| Build variable `ADMIN_ROLES` | Who may manage the home page (services, categories and news), e.g. `portal-api:admin` |
| Build variable `NEWS_ROLES` | Optional: who else may manage the news, e.g. `portal-api:news`. Without it, admins only |
| Build variables `WIKI_URL`, `WIKI_SITE_ID` and Worker secret `WIKI_API_KEY` | Optional: to search the team's Wiki.js ([docs/configuration.md](docs/configuration.md#search)) |
| Build variable `NODE_VERSION` | The major version in `package.json` `engines` |
| Build variable `WORKERS_DEV` | `false` to turn off the `*.workers.dev` URL once the portal's domain is attached; on when unset |
| Build variable `PREVIEW_URLS` | `false` to give Previews no URL; on when unset, whatever `WORKERS_DEV` is |
| Build variable `WORKER_NAME` | Only when the Worker is not named `cmsrobo-portal`; it must match the Worker's name |

### Previews

Every push to a branch other than `release` builds a [Preview](https://developers.cloudflare.com/workers/previews/) with `npm run deploy:preview`, which checks that the D1 its build variables name isn't one production is bound to (it asks Cloudflare, `scripts/check-preview-d1.mjs`), migrates it and runs `wrangler preview`, at `<preview name>-<worker name>.<subdomain>.workers.dev`; the build log gives the URL. Previews inherit no bindings, so the generated `wrangler.jsonc` gives them their own `previews` block: the same D1 and settings, from the Preview build's variables, and rate limit namespaces of their own. `wrangler deploy` doesn't read that block.

- Previews are built with the Preview build variables, not production's: they need `APP_CONFIG`, `ADMIN_ROLES` and the rest there too, and `D1_DATABASE_ID` there must name the Previews' D1, never production's. All Previews share that one D1: content edited on a Preview shows only on Previews. A migration on a branch changes that shared database, so keep migrations backwards compatible.
- Preview URLs are public, like the portal. Put them behind Cloudflare Access if the branch's work shouldn't be seen.
- Sign-in on a Preview needs its `/auth/callback` URL in the Keycloak client's redirect URIs and its origin in the web origins and in the CORS settings of every API a widget calls ([docs/keycloak.md](docs/keycloak.md)). Without it, the Preview shows the public home page and sign-in fails.

Attach the portal's domain to the Worker in Cloudflare (Workers → the Worker → Domains & Routes). After a deploy, check the headers with `curl -I` on `/`, a client-side route, `/config.json`, a file under `/assets/` and `/api/v1/services`.

Migrations run before the new code is live, so the code still serving must keep working on the new schema: add, don't rename or drop, in the same release.

## Installing as an app

The portal can be installed as an app that opens in its own window. It has a web app manifest and icons but no service worker: every page needs Keycloak and the team's APIs, so there is nothing useful to show offline, and a cached `index.html` would hold back new versions.

- When a Chromium browser (Chrome, Edge, Android) offers the install, the header shows an **Install app** button, signed in or not, in place of the browser's own banner; it opens the browser's install dialog (`src/install.ts`). Other browsers never offer it, so the button does not show there: on iOS and iPadOS, use Share → Add to Home Screen in Safari.
- The icons in `public/` are rendered from the SVGs in `scripts/icons/` by `scripts/icons/build.sh` (needs ImageMagick 7). They are a placeholder until the team has a logo: replace the SVGs, run the script and commit the PNGs. Keep the artwork of `icon-maskable.svg` inside the middle 80%, which every launcher shape keeps.
- `src/manifest.ts` holds the manifest, the app's name and the theme color. `scripts/manifest-file.ts` serves it in `npm run dev` and puts one named plain Portal in every build, which `write-config.mjs` then rewrites.

## Styling

Styling uses [Chakra UI v3](https://chakra-ui.com/) with the team theme from `@team6083/ui`. `UiProvider` in `src/root.tsx` sets up the theme and color mode.
