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
| `services` | no | The home page's links, in order. Default: none. |
| `services[].url` | yes | The service's address; `http` or `https` only. |
| `services[].name` | yes | Its name. |
| `services[].description` | no | One line on what it is for. |
| `services[].note` | no | Who may use it or how to get access, in small print. |
| `services[].icon` | no | One of `archive`, `book`, `chart`, `clock`, `folder`, `key`, `link`, `mail`, `message`, `printer`, `scan`, `tag`. Default `link`. |
| `services[].beta` | no | `true` shows a beta badge. |
| `services[].category` | no | The `id` of the category it is listed under. Services without one are listed under "Other", after the categories. |
| `categories` | no | The headings the home page groups services under, in order. A category no service names is not shown. With none in use, the services are listed without headings. Default: none. |
| `categories[].id` | yes | What services name in `category`; unique. |
| `categories[].name` | yes | The heading. |
| `news` | no | Notices for the top of the home page; only the one with the newest `date` is shown. Default: none. |
| `news[].text` | yes | The notice, one short line. |
| `news[].date` | yes | When it was posted, as `YYYY-MM-DD`. |
| `news[].url` | no | Where the notice links to; `http` or `https` only. |
| `widgets` | no | Boxes above the services, for signed-in users, each showing what waits for the user in one team system. Default: none. |
| `widgets[].type` | yes | Which system: `procurement-hub`. |
| `widgets[].api` | yes | The name in `apis` of that system's API. |
| `widgets[].url` | yes | The system's web app, which the widget links into; `http` or `https` only. |

Text fields (`name`, `description`, `note`, `text`, and `categories[].name`) take a string, or an object keyed by locale (`{"en": "...", "zh-TW": "..."}`); English is the fallback.

### Widgets

A widget calls its API from the browser with the signed-in user's access token, so the API must accept that token (an Audience mapper on the portal's client, see [keycloak.md](keycloak.md)) and allow the portal's origin in CORS. A widget shows only when it has something for the user: work waiting, or an error (its API refuses the token or can't be reached), shown in its own box while the rest of the page works. While it loads, when nothing waits, or when the user has no access to the system (`missing_role`), it shows nothing; with no widget showing, neither does the "Waiting for you" heading.

| `type` | Calls | Shows |
| --- | --- | --- |
| `procurement-hub` | `GET /api/v1/me/tasks` | Drafts, proposals, reviews and returned items; for purchasers and receivers also items to purchase, draft orders, delivery problems, lines to close and deliveries to match. procurement-hub's `CORS_ALLOWED_ORIGINS` must include the portal's origin. |

Nothing about the organization is in the repository: its name, its services and its Keycloak address all come from `config.json`.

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

## Development

`npm run dev` serves `config.local.json` at `/config.json`. Copy `config.example.json` to start. The file is not committed.
