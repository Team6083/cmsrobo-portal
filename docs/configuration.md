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
| `widgets[].type` | yes | Which system's API: `procurement-hub` or `work-orders`. |
| `widgets[].api` | yes | The name in `apis` of that system's API. |
| `widgets[].url` | yes | The system's web app, which the widget links into; `http` or `https` only. For `procurement-hub`, that is [SupplyHub](https://github.com/Team6083/SupplyHub); for `work-orders`, [botyard](https://github.com/Team6083/botyard). |
| `search` | no | The team systems the portal's search asks, for signed-in users, in the order their results show. Default: none; the search then covers the portal's own services, pages and news. |
| `search[].type` | yes | Which system's API: `partbook`, `procurement-hub`, `scrollback` or `wikijs`. |
| `search[].api` | yes, except for `wikijs` | The name in `apis` of that system's API. Leave it out for `wikijs`, which goes through the portal's own API. |
| `search[].url` | yes | The system's web app, which the results link into; `http` or `https` only. |
| `search[].name` | no | Shown beside the heading, to tell two sources of one type apart, e.g. a Slack workspace's name. |

The home page's services, categories and news are not in `config.json`: admins manage them on the portal's Manage page ([content-api.md](content-api.md)). A `config.json` that still has `services`, `categories` or `news` is invalid.

### Widgets

A widget calls its API from the browser with the signed-in user's access token, so the API must accept that token (an Audience mapper on the portal's client, see [keycloak.md](keycloak.md)) and allow the portal's origin in CORS. A widget shows only when it has something for the user: work waiting, or an error (its API refuses the token or can't be reached), shown in its own box while the rest of the page works. While it loads, when nothing waits, or when the user has no access to the system (`missing_role`), it shows nothing; with no widget showing, neither does the "Waiting for you" heading.

| `type` | Calls | Shows |
| --- | --- | --- |
| `procurement-hub` | `GET /api/v1/me/tasks` | Drafts, proposals, reviews and returned items; for purchasers and receivers also items to purchase, draft orders, delivery problems, lines to close and deliveries to match. Links open the matching SupplyHub pages. procurement-hub's `CORS_ALLOWED_ORIGINS` must include the portal's origin. |
| `work-orders` | `GET /api/v1/workshops`, `GET /api/v1/work-order-groups`; for inspectors also `GET /api/v1/work-orders` | Work assigned to the user and their own work orders that were returned; for production managers also work orders awaiting acceptance and accepted ones nobody is assigned to; for inspectors those with parts to inspect. Each with how many are overdue. Links open the matching view of botyard's work order page. work-orders' `CORS_ALLOWED_ORIGINS` must include the portal's origin. |

To show work orders, add the API to `apis` and the widget to `widgets`; without them the portal never calls work-orders:

```json
"apis": { "workOrders": { "baseUrl": "https://<work-orders host>" } },
"widgets": [{ "type": "work-orders", "api": "workOrders", "url": "https://<botyard host>/" }]
```

The API can't filter by parts awaiting inspection, so the widget looks through the 100 most urgent work orders in progress; with more than that in progress, the number to inspect ends in `+`, and the row is missing if none of the 100 has parts to inspect.

### Search

The search opens on every page from the header, with `/` or with Ctrl+K (⌘K on a Mac). The browser calls each system's existing search API directly with the user's token, so everyone finds only what they may see there. Each system's `CORS_ALLOWED_ORIGINS` must include the portal's origin, and the token must carry its audience and roles ([keycloak.md](keycloak.md#mappers)). A system that answers 403 is left out; one that fails says so without holding up the others.

| `type` | Calls | Finds | `url` |
| --- | --- | --- | --- |
| `partbook` | `GET /api/v1/parts`, `GET /api/v1/companies` | Parts by name, manufacturer part number or supplier SKU; companies by name or alias | SupplyHub |
| `procurement-hub` | `GET /api/v1/batches`, `GET /api/v1/vendor-orders` | Batches by title; vendor orders by `VO-` number or the vendor's order number | SupplyHub |
| `scrollback` | `GET /api/v1/search` | Archived Slack messages, one source per workspace | The workspace's page in Scrollback, `https://<scrollback host>/w/<key>/` |
| `wikijs` | The portal's own `GET /api/v1/search/wiki` | The team wiki's pages, by their text | The wiki (Wiki.js 3) |

`wikijs` is the exception to calling each system directly: Wiki.js accepts only keys it issued, not Keycloak's tokens, so the portal's Worker searches it with one key. Everyone who passes `ALLOWED_ROLES` therefore finds the same pages, whatever they may read in the wiki itself. To set it up:

1. In the wiki, make a group that may only read pages, and only those every portal member may know of: their titles and descriptions show in the search. Give it no other permission.
2. Issue a system API key for that group alone, and note when it expires: after that the search says it couldn't load the wiki.
3. Set the build variables `WIKI_URL` and `WIKI_SITE_ID` (the `id` in `<wiki>/_api/sites/current`).
4. Set the key as a secret of the Worker, not a build variable: `npx wrangler secret put WIKI_API_KEY --name <Worker's name>`. Deploys keep it.
5. Add `{ "type": "wikijs", "url": "https://<wiki>/" }` to `search` in `APP_CONFIG`, and deploy.

A Preview needs the two variables among the Preview build variables and a secret of its own (`npx wrangler preview secret put WIKI_API_KEY`); without them its wiki section says it couldn't load.

work-orders is not in the search: its API has filters but no text search over work orders.

To add a system, write its adapter in `src/integrations/`, add its type to `SEARCH_SOURCE_TYPES` in `src/config-schema.ts`, and list what it finds in `src/search/sources.ts`.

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
| `OIDC_AUDIENCE`, `ADMIN_ROLES`, `NEWS_ROLES`, `ALLOWED_ROLES`, `OIDC_CLOCK_SKEW`, `OIDC_GROUPS_CLAIM`, `LOG_LEVEL`, `WIKI_URL`, `WIKI_SITE_ID` | see below | Copied into the Worker's settings. |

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
| `WIKI_URL` | for `wikijs` | The wiki's address, e.g. `https://wiki.example.org`. |
| `WIKI_SITE_ID` | for `wikijs` | The wiki site's UUID. |
| `WIKI_API_KEY` | for `wikijs` | A Wiki.js system API key ([Search](#search)). A secret set on the Worker itself; the build never reads or writes it. Without any of these three only the wiki search fails. |
| `APP_VERSION`, `APP_COMMIT` | yes | Set by the build, sent in `X-App-Version` and `X-App-Commit`. |

In development these come from `.dev.vars` (not committed) and `wrangler.dev.jsonc`.

### Logs

The Worker's JSON log lines are kept in Workers Logs, for production and Previews: in the Cloudflare dashboard, open the Worker's **Observability** tab. To find one request, search for the `X-Request-ID` its response carried; a `500 internal_error` has a line with `msg` `internal_error` and the cause in `error`. `npx wrangler tail <worker name>` shows them live.

## Development

`npm run dev` serves `config.local.json` at `/config.json`. Copy `config.example.json` to start. The file is not committed. For the content API, run `npm run dev:api` beside it ([content-api.md](content-api.md#development)).
