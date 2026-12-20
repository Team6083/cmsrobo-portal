# Configuration

The build contains no environment-specific values. At start-up the app fetches `config.json` (relative to the base path, with `cache: 'no-cache'`). If it is missing or invalid, the app shows the configuration error page and starts nothing else.

## config.json

| Field | Required | Description |
| --- | --- | --- |
| `apis` | yes | The APIs the app calls, keyed by service name. |
| `apis.<name>.baseUrl` | yes | Base URL of that API. Must be `https` in deployed builds. |
| `oidc.authority` | yes | Keycloak realm URL (the OIDC issuer). Must be `https` in deployed builds. |
| `oidc.clientId` | yes | Keycloak client ID of this app. |
| `oidc.scope` | yes | Scopes to request, space-separated. |

`config.example.json` shows the shape. `apiBaseUrl` is not used; every API goes under `apis`, even when there is only one. In code, read a base URL with `useApiBaseUrl("<name>")` from `app/config.ts`.

The origins of every `apis.<name>.baseUrl` and of `oidc.authority` are added to the CSP `connect-src`.

## Build-time environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_COMMIT_SHA` | yes, for production builds | Git commit of the build. Written to `version.json`. |
| `APP_CONFIG` | no | The whole `config.json` as JSON. When set, `npm run build:cloudflare` validates it and writes `build/client/config.json`. |
| `VITE_BASE_PATH` | no | Base path, only when the app is served under a sub-path. Default `/`. |

## Development

`npm run dev` serves `config.local.json` at `/config.json`. Copy `config.example.json` to start. The file is not committed.
