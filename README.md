# cmsrobo-portal

The team portal: a home page that links to the team's services, as a single-page app built with React Router (SPA mode), Vite and Chakra UI v3 with the team theme from `@team6083/ui`. It is served as static files from Cloudflare Workers static assets.

## Development

Requires the Node version in `package.json` `engines`.

```bash
npm install
cp config.example.json config.local.json   # edit to match your environment
npm run dev
```

The app reads its settings from `/config.json` at start-up. In development, `npm run dev` serves `config.local.json` (not committed) at that path. See [docs/configuration.md](docs/configuration.md).

## Building

```bash
VITE_APP_COMMIT=$(git rev-parse HEAD) \
APP_CONFIG="$(cat config.local.json)" \
npm run build:cloudflare
```

- `VITE_APP_COMMIT` is required: the build embeds it and writes it to `version.json`, so open pages can tell when a newer version is deployed.
- `scripts/write-config.mjs` runs after the build. It validates `APP_CONFIG` and writes `build/client/config.json`, `build/client/_headers` (CSP, security headers, caching) and `wrangler.jsonc`. An invalid `APP_CONFIG` fails the build. Without `APP_CONFIG`, no `config.json` is written and the deployer provides one.
- `wrangler.jsonc` is generated and not committed. To change the Workers compatibility date, edit `COMPATIBILITY_DATE` in `scripts/write-config.mjs` and test.

## Deployment

Publishing a GitHub Release deploys it: create the release with a new tag `vX.Y.Z` (strict semver) and generate the release notes. `.github/workflows/deploy.yml` checks the tag, builds with `npm run build:cloudflare` and runs `wrangler deploy`, which serves `build/client` with SPA fallback (`not_found_handling = "single-page-application"`). Pre-releases are not deployed; run the workflow by hand to redeploy `main`.

The workflow uses the GitHub environment `production`:

| Name | Kind | Value |
| --- | --- | --- |
| `APP_CONFIG` | secret | The whole `config.json` ([docs/configuration.md](docs/configuration.md)) |
| `CLOUDFLARE_API_TOKEN` | secret | An API token that may edit Workers scripts |
| `CLOUDFLARE_ACCOUNT_ID` | secret | The Cloudflare account ID |
| `WORKER_NAME` | variable | Optional; the Worker's name. Default: the package name |

Attach the portal's domain to the Worker in Cloudflare (Workers → the Worker → Domains & Routes). After a deploy, check the headers with `curl -I` on `/`, a client-side route, `/config.json` and a file under `/assets/`.

## Styling

Styling uses [Chakra UI v3](https://chakra-ui.com/) with the team theme from `@team6083/ui`. `UiProvider` in `src/root.tsx` sets up the theme and color mode.
