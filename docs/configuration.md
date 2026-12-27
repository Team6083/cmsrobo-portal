# Configuration

The build contains no environment-specific values. At start-up the app fetches `config.json` (relative to the base path, with `cache: 'no-cache'`). If it is missing or invalid, the app shows the configuration error page and starts nothing else.

## config.json

| Field | Required | Description |
| --- | --- | --- |
| `apis` | yes | The APIs the app calls, keyed by service name. |
| `apis.<name>.baseUrl` | yes | Base URL of that API. Must be `https` in deployed builds. |
| `oidc.authority` | yes | Keycloak realm URL (the OIDC issuer). Must be `https` in deployed builds. |
| `oidc.clientId` | yes | Keycloak client ID of this app (`cmsrobo-portal-web`, see [keycloak.md](keycloak.md)). |
| `oidc.scope` | yes | Scopes to request, space-separated. |
| `orgName` | no | The organization's display name, shown in the header, footer and page title. |
| `widgets` | no | Boxes above the services, for signed-in users, each showing what waits for the user in one team system. Default: none. |
| `widgets[].type` | yes | Which system's API: `procurement-hub`. |
| `widgets[].api` | yes | The name in `apis` of that system's API. |
| `widgets[].url` | yes | The system's web app, which the widget links into; `http` or `https` only. For `procurement-hub`, that is [SupplyHub](https://github.com/Team6083/SupplyHub). |

The home page's services, categories and news are not in `config.json`: admins manage them on the portal's Manage page ([content-api.md](content-api.md)). A `config.json` that still has `services`, `categories` or `news` is invalid.

### Widgets

A widget calls its API from the browser with the signed-in user's access token, so the API must accept that token (an Audience mapper on the portal's client, see [keycloak.md](keycloak.md)) and allow the portal's origin in CORS. A widget shows only when it has something for the user: work waiting, or an error (its API refuses the token or can't be reached), shown in its own box while the rest of the page works. While it loads, when nothing waits, or when the user has no access to the system (`missing_role`), it shows nothing; with no widget showing, neither does the "Waiting for you" heading.

| `type` | Calls | Shows |
| --- | --- | --- |
| `procurement-hub` | `GET /api/v1/me/tasks` | Drafts, proposals, reviews and returned items; for purchasers and receivers also items to purchase, draft orders, delivery problems, lines to close and deliveries to match. Links open the matching SupplyHub pages. procurement-hub's `CORS_ALLOWED_ORIGINS` must include the portal's origin. |

Nothing about the organization is in the repository: its name and its Keycloak address come from `config.json`, its services and news from the content API.

`config.example.json` shows the shape. `apiBaseUrl` is not used; every API goes under `apis`, even when there is only one. In code, read a base URL with `useApiBaseUrl("<name>")` from `src/config.ts`.

The origins of every `apis.<name>.baseUrl` and of `oidc.authority` are added to the CSP `connect-src`.

## Build-time environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_APP_COMMIT` | no | Git commit of the build. Written to `version.json`. Default: `WORKERS_CI_COMMIT_SHA`, else `git rev-parse HEAD`; a production build fails without any. |
| `APP_CONFIG` | on Workers Builds | The whole `config.json` as JSON. When set, `npm run build:cloudflare` validates it and writes `build/client/config.json`. Required when `WORKERS_CI` is set. |
| `VITE_APP_VERSION` | no | Release version without the leading `v` (e.g. `1.2.0`), shown in the footer instead of the commit. Default: from the one `vX.Y.Z` tag on the built commit, if the checkout has tags. |
| `VITE_BUILD_DATE` | no | ISO time the build ran, shown in the build details. Default: now. |
| `WORKER_NAME` | no | Name of the Cloudflare Worker in the generated `wrangler.jsonc`. Default: the package name. |
| `WORKERS_DEV` | no | `false`, `0` or `off` sets `workers_dev: false` in the generated `wrangler.jsonc`, turning off the `*.workers.dev` URL. Default: on. |
| `PREVIEW_URLS` | no | `false`, `0` or `off` sets `preview_urls: false` in the generated `wrangler.jsonc`, so Previews get no URL. Default: on, also when `WORKERS_DEV` turns the `*.workers.dev` URL off. |
| `VITE_BASE_PATH` | no | Base path, only when the app is served under a sub-path. Default `/`. |
| `D1_DATABASE_ID` | on Workers Builds | The D1 database's id: production's in the production build variables, the Previews' in the Preview build variables. Never production's for Previews, or a branch writes to production data: `npm run deploy:preview` refuses a D1 that production is bound to. |
| `D1_DATABASE_NAME` | no | Its name, for `wrangler d1` commands. Default `cmsrobo-portal`. |
| `OIDC_AUDIENCE`, `ADMIN_ROLES`, `NEWS_ROLES`, `ALLOWED_ROLES`, `OIDC_CLOCK_SKEW`, `OIDC_GROUPS_CLAIM`, `LOG_LEVEL` | see below | Copied into the Worker's settings. |

### Worker settings

The build writes these into `wrangler.jsonc` as the Worker's `vars`, for production and Previews alike, from that build's build variables. A Worker missing a required one answers every API request with `500 config_error`.

| Setting | Required | Description |
| --- | --- | --- |
| `OIDC_ISSUER` | yes | Set by the build from `oidc.authority`. |
| `OIDC_AUDIENCE` | yes | The API client's ID in Keycloak, which the portal's access tokens must carry in `aud`, e.g. `portal-api` ([keycloak.md](keycloak.md#content-api)). A Workers Builds build fails without it; elsewhere it defaults to `portal-api`. |
| `ADMIN_ROLES` | yes | Comma-separated roles that may manage content, as `<role>` or `<client-id>:<role>`, e.g. `portal-api:admin`. A Workers Builds build fails without it. |
| `NEWS_ROLES` | no | Comma-separated roles that may manage the news on `/news`, besides admins, e.g. `portal-api:news`. They can't change the services. Default: admins only. |
| `ALLOWED_ROLES` | no | Roles needed to count as a member: without one, a person sees only `public` items, `restricted` ones included. Default: anyone signed in. |
| `OIDC_CLOCK_SKEW` | no | Clock skew allowed on token times, e.g. `60s`. Default `60s`. |
| `OIDC_GROUPS_CLAIM` | no | The token claim with the groups. Default `groups`. |
| `LOG_LEVEL` | no | `debug`, `info`, `warn` or `error`. Default `info`. |
| `APP_VERSION`, `APP_COMMIT` | yes | Set by the build, sent in `X-App-Version` and `X-App-Commit`. |

In development these come from `.dev.vars` (not committed) and `wrangler.dev.jsonc`.

## Development

`npm run dev` serves `config.local.json` at `/config.json`. Copy `config.example.json` to start. The file is not committed. For the content API, run `npm run dev:api` beside it ([content-api.md](content-api.md#development)).
