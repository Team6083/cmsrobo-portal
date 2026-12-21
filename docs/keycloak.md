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

Add the `/auth/callback` URL of every other place the portal is deployed (previews, a sub-path) to the redirect URIs and its origin to the web origins. Don't use wildcards. A Preview's URL is `<preview name>-<worker name>.<subdomain>.workers.dev` and changes with the branch, so add only the Previews someone needs to sign in to, and remove them when the branch is merged.

`config.json` uses this client ID in `oidc.clientId`, the realm URL in `oidc.authority` and `openid profile email` in `oidc.scope`.

## Mappers

One Audience mapper per API the portal calls, on this client's dedicated scope (*Client scopes → cmsrobo-portal-web-dedicated → Mappers*), with *Add to access token* on, so a single access token carries all of them:

| API | Included Client Audience |
| --- | --- |
| procurement-hub (widget `procurement-hub`) | `procurement-hub-api` |

## Roles

Assign to the dedicated scope (*Scope → Assign role*) the roles an API the portal calls reads from the token. With Full scope allowed off, a role not assigned there never reaches the token.

| API | Roles |
| --- | --- |
| procurement-hub | The client roles of `procurement-hub-api` named in its `ALLOWED_ROLES`, `PURCHASER_ROLES` and `RECEIVER_ROLES`. Without them the widget says the user has no access, or leaves out purchasing and receiving work. |

procurement-hub syncs team memberships from every token it receives ([Team6083/procurement-hub#149](https://github.com/Team6083/procurement-hub/issues/149)). Until it syncs only from its own client, don't add its widget in a deployment whose procurement-hub uses role-mapping rules: the portal's token lacks the claims those rules match, and the sync would drop the user's team memberships and batch assignments.

## Token lifetimes

| Setting | Value |
| --- | --- |
| Access token lifespan | 5 minutes |
| Revoke refresh token | On, max reuse 0 |
| SSO session idle | Per realm (for example 30 minutes to a few hours) |
| `offline_access` | Not requested |

The portal keeps tokens in sessionStorage and renews them with the refresh token only.

sessionStorage belongs to one tab, so the first time a tab opens the portal it sends the browser to Keycloak with `prompt=none`, a top-level redirect rather than a check-sso iframe. With an SSO session at Keycloak the user comes back signed in without a click; without one Keycloak answers `login_required` and the portal stays signed out with its Sign in button. A tab tries this once: after signing out, or when no SSO session was found, it waits for the button.

## Logout redirect URIs

Valid post logout redirect URIs: `https://<portal host>/`; in the testing realm also `http://localhost:5173/`.
