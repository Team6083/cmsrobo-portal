# Content API

The home page's services, categories and news live in a D1 database, served by the portal's own Worker at `/api/v1` and edited on the portal's **Manage** page (`/admin`). Admins change them without a build or a deploy. Deployment settings (`apis`, `oidc`, `orgName`, `widgets`) stay in `config.json` ([configuration.md](configuration.md)).

The API is described in [`api/openapi.yaml`](../api/openapi.yaml), generated from the zod schemas in `src/content-schema.ts`, which the Worker checks requests with and the Manage page's forms check input with. After changing the API, run `npm run openapi` and commit the result; CI fails when it is out of date.

## Layout

| Path | What |
| --- | --- |
| `worker/` | The Worker: routing and errors (`app.ts`), token checks (`auth.ts`), D1 (`store.ts`), who sees what (`visibility.ts`), caching and rate limits. `index.ts` sends everything outside `/api/` to the static files. |
| `migrations/` | D1 schema, applied by `wrangler d1 migrations apply` before every deploy. |
| `src/content-schema.ts`, `src/services-document.ts` | The shapes and rules, shared by the Worker, the SPA and `scripts/openapi.ts`. The second checks icon names, so it holds all of them; the home page doesn't load it. |
| `src/admin/`, `src/routes/admin.tsx` | The Manage page. |
| `scripts/wrangler-config.mjs` | The generated `wrangler.jsonc`: bindings, rate limits, Previews. `wrangler.example.toml` shows the same in TOML; a test keeps them in step. |

Only `/api/*` runs the Worker (`run_worker_first`); every other request is a static file and doesn't count toward the Workers request allowance.

## Who sees what

Every category, service and news item has a `visibility`:

| `visibility` | Seen by |
| --- | --- |
| `public` (default) | Everyone, signed in or not. |
| `signed_in` | Anyone signed in who passes `ALLOWED_ROLES`. |
| `restricted` | Anyone who passes `ALLOWED_ROLES` and has one of `audience.roles` or is in one of `audience.groups` (a group counts its subgroups' members). |

A service whose setting is public follows its category ("Same as its category" on the Manage page). Taken out of the category (moved to Other, or the category deleted), it takes the category's setting instead of turning public; when both were restricted it keeps its own audience.

Admins (`ADMIN_ROLES`) see everything. Who may manage what: admins the services and categories (`/admin`) and the news; `NEWS_ROLES` only the news (`/news`). A service shows only to someone who may see both it and its category; a category with no service someone may see is hidden from them. The Worker filters before answering, so what someone may not see never reaches their browser, nor do the rules themselves. Hiding a link is not access control: the service itself still has to check who comes in.

Roles are written `<role>` (realm role) or `<client-id>:<role>`; groups by full path, `/members/mechanical`. Prefer groups: a realm role reaches the portal's token only once it is assigned to the portal client's dedicated scope ([keycloak.md](keycloak.md)), so a restricted item naming an unassigned role is seen by admins alone.

## Passing on the username

A service's `url` may have `{username}` in its query string, such as `https://service.example.com/login?email={username}@example.com`. The portal's page replaces it with the signed-in person's Keycloak username (`preferred_username`), URL-encoded, when it shows the link. For a visitor, or an account without a username, it leaves out every query parameter that has the placeholder: `https://service.example.com/login`. The API refuses it anywhere but the query string (`username_outside_query`), where it could change which page or site opens.

It is only a hint for the service's sign-in page: anyone can change it, so the service must still authenticate the person. Restrict the service to a group or role when not everyone has an account there.

## Icons

A service's `icon` is the name of a [Lucide icon](https://lucide.dev/icons), such as `book-open`; without one it shows `link`. The Manage page searches them by name and by Lucide's tags, and the API refuses a name that doesn't exist.

The build copies the SVGs from the `lucide-static` package to `/assets/lucide-<version>/`, and a page loads only the ones it shows. After updating `lucide-static`, run `npm run icons` and commit `src/lucide-names.ts`; CI fails when it is out of date. A saved name that a new version no longer has shows as `link`, and the Manage page asks for another at the next save.

`lucide_icon` in D1 holds the name. `icon` keeps the portal's older name for the same picture, where there is one, so code from before Lucide names still works during a deploy or after a rollback. `GET /services` gives those older names too unless asked for `?icons=lucide`, for pages loaded before. `PUT /admin/services` needs `?icons=lucide` too: without it a save is refused with `reload_required`, so a Manage page from before can't store its names as Lucide's.

Don't edit services while rolled back to a version from before Lucide names. A save there rewrites every service, and drops each icon that has no older name, such as `robot-arm`; after rolling forward, those have to be picked again.

## Endpoints

| Endpoint | Who | Notes |
| --- | --- | --- |
| `GET /services` | Anyone | Categories and services the caller may see. |
| `GET /news` | Anyone | The newest five news items the caller may see. |
| `GET /me` | Signed in | Who the API takes the caller for, and whether they are an admin; the SPA shows **Manage** from it. |
| `GET /search/wiki?q=` | Signed in, passing `ALLOWED_ROLES` | Up to five of the team wiki's pages, found with the Worker's own wiki key ([configuration.md](configuration.md#search)). |
| `GET`, `PUT /admin/services` | Admins | The whole list, replaced as one. `PUT` needs `If-Match` with the ETag from the last `GET`; a stale one is `412`. |
| `GET`, `POST /admin/news`, `GET`, `PATCH`, `DELETE /admin/news/{id}` | Admins | One item at a time; `PATCH` and `DELETE` need `If-Match`. |

`GET /services` and `GET /news` take a token when there is one. A token that fails the check is `401`, never a fall-back to public items. Every write goes into `audit_log` with who made it and what changed.

## Caching

| | Worker cache | Browser, signed out | Browser, signed in |
| --- | --- | --- | --- |
| `/services` | 15 minutes | `public, max-age=3600, stale-while-revalidate=86400` | `private, max-age=300` |
| `/news` | 60 seconds | `public, max-age=60` | `private, max-age=60` |

The Worker filters cached content for each caller. If fewer than five of the 50 cached news items are visible, one additional D1 query searches the full feed for the newest five visible items. A change reaches the person who saved it at once: after a save, their home page skips the browser's cache for five minutes. Others see it within about 2 minutes for news. For services, signed-in people see it within 20 minutes; signed-out visitors within 75 minutes, though a browser may show its old copy once more, while it fetches the new one, for up to a day after that (`stale-while-revalidate`). A service made non-public can so stay in a visitor's browser for that long. The Worker cache is per Cloudflare location and works only on a custom domain: on `*.workers.dev` and Preview URLs, every request reads D1.

A wiki search's results stay in the Worker's cache for 60 seconds, shared by everyone who types the same; the browser keeps none.

The home page keeps the last copy and shows it, with a note, when the API fails or turns it away: a visitor's in localStorage, a signed-in person's in sessionStorage, which goes with the tab like the session's tokens. Signing out clears both.

## Rate limits

Per client IP, per minute, counted at each Cloudflare location:

| Binding | Limit |
| --- | --- |
| `PORTAL_RL_SERVICES_TW` / `_OTHER` | `/services`: 60 from Taiwan, 10 from elsewhere |
| `PORTAL_RL_NEWS_TW` / `_OTHER` | `/news`: 120 from Taiwan, 10 from elsewhere |
| `PORTAL_RL_WRITE` | Writes: 10 per admin (`sub`) |
| `PORTAL_RL_BAD_TOKEN` | Requests with a token that fails the check: 10 per IP |
| `PORTAL_RL_SEARCH` | `/search/wiki`: 60 per person (`sub`) |

Over the limit is `429` with `Retry-After`. These protect D1 and the wiki; a request turned away still counts as a Worker request.

A rate limit's `namespace_id` is shared by the whole Cloudflare account: two Workers using the same id share one counter. The portal uses 2001–2007 in production and 2101–2107 in Previews (`RATE_LIMITS` in `scripts/wrangler-config.mjs`). Another Worker on the account must use other ids.

## Development

```bash
cp config.example.json config.local.json      # if not done yet
echo 'ADMIN_ROLES=portal-api:admin' > .dev.vars
npm run dev:api     # the Worker on :8787 with a local D1, migrated
npm run db:seed     # optional: import services and news from old-config.local.json
npm run dev         # the SPA on :5173; /api goes to :8787
```

To start from an existing deployment's content, save its old `config.json` (with `services`, `categories` and `news`) as `old-config.local.json` before `npm run db:seed`, and keep those fields out of `config.local.json`, which the SPA refuses with them.

`npm run dev:api` writes `wrangler.dev.jsonc` (not committed) with the issuer from `config.local.json`, so sign-in uses the real Keycloak. `.dev.vars` holds the Worker's settings for development ([configuration.md](configuration.md#worker-settings)).

`npm test` runs the Worker's tests in workerd with a local D1, beside the SPA's.

## Importing and exporting JSON

The Manage page (`/admin`, admins only) has **Export JSON** and **Import JSON**; news editors (`NEWS_ROLES`) don't get them. The file holds `categories`, `services` and `news`, the same fields an old `config.json` had, with `visibility` and `audience` on each item; an export leaves out the news's ids, versions and times.

Importing checks every item with the API's own rules (`src/admin/transfer.ts`, shared with `scripts/import-content.ts`) and lists every problem, with where it is, before anything changes. Then:

- The file's categories and services replace the editor's as unsaved changes, unsaved edits already there included (the dialog says so): look them over and press Save, or discard them. A file without either leaves them alone.
- Its news is added at once, skipping items already there with the same date and text. Each item is one write, and a person may write 10 times a minute: past 10 items the import waits a minute and goes on by itself.

An old `config.json` imports as it is: its other fields are ignored and every item without a `visibility` is public. An export says `"icons": "lucide"`; in a file without that, the names the portal used before Lucide's (`book`, `chart`, `folder`, `key`, `message`, `scan`) become the Lucide names of the same pictures, and the import dialog lists them.

## Moving content out of an old config.json

Run once per D1, before the first deploy with the content API, so the home page is never empty. The build drops `services`, `categories` and `news` from `APP_CONFIG` with a warning. Import them separately into D1.

1. Save the current `APP_CONFIG` as `old-config.json`, and the same without `services`, `categories` and `news` as `new-config.json`.
2. Signed in to Cloudflare with wrangler, generate `wrangler.jsonc` for that D1, create the tables and import:

   ```bash
   D1_DATABASE_ID=<the D1's id> APP_CONFIG="$(cat new-config.json)" npm run build:cloudflare
   npx wrangler d1 migrations apply DB --remote
   node scripts/import-content.ts old-config.json > import.sql
   npx wrangler d1 execute DB --remote --file import.sql
   ```

3. Put `new-config.json` in `APP_CONFIG` and deploy. The deploy's own migration step finds nothing left to apply.

The importer checks the content with the API's rules and imports every item as `public`. It refuses to run on a database that already has content. Keep `old-config.json` out of the repository: it holds the organisation's content.
