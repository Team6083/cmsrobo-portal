# Keycloak

The portal signs in with Keycloak through a public client using the authorization code flow with PKCE. Set up one client in each realm the portal runs against (testing and production).

## Client

| Setting | Value |
| --- | --- |
| Client ID | `cmsrobo-portal-web` |
| Client authentication | Off (public client) |
| Standard flow | On |
| PKCE method | S256 |
| Direct access grants, implicit flow, service accounts | Off |
| Valid redirect URIs | `https://<portal host>/auth/callback`; in the testing realm also `http://localhost:5173/auth/callback` |
| Web origins | `https://<portal host>`; in the testing realm also `http://localhost:5173` |
| Full scope allowed | Off |

Add the `/auth/callback` URL of every other place the portal is deployed (previews, a sub-path) to the redirect URIs and its origin to the web origins. Don't use wildcards.

`config.json` uses this client ID in `oidc.clientId`, the realm URL in `oidc.authority` and `openid profile email` in `oidc.scope`.

## Mappers

None yet. When the portal calls an API, add an Audience mapper on this client for that API's audience (`<app>-api`), one per API, so a single access token carries all of them.

## Roles

None yet. Assign roles to the client's dedicated scope only when an API the portal calls needs them.

## Token lifetimes

| Setting | Value |
| --- | --- |
| Access token lifespan | 5 minutes |
| Revoke refresh token | On, max reuse 0 |
| SSO session idle | Per realm (for example 30 minutes to a few hours) |
| `offline_access` | Not requested |

The portal keeps tokens in sessionStorage and renews them with the refresh token only.

## Logout redirect URIs

Valid post logout redirect URIs: `https://<portal host>/`; in the testing realm also `http://localhost:5173/`.
