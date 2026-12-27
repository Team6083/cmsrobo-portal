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
| The portal's content API | `portal-api` |
| procurement-hub (widget and search `procurement-hub`) | `procurement-hub-api` |
| partbook (search `partbook`) | `partbook-api` |
| Scrollback (search `scrollback`) | Its `OIDC_AUDIENCE` |

Scrollback also reads the user's Slack ID from the token: copy the mapper for its `OIDC_SLACK_CLAIM` (default `slack_user_id`) from Scrollback's own client, with *Add to access token* on.

And a Group Membership mapper on the same scope, for items restricted to groups ([content-api.md](content-api.md#who-sees-what)):

| Setting | Value |
| --- | --- |
| Token claim name | `groups` (or what `OIDC_GROUPS_CLAIM` names) |
| Full group path | On |
| Add to access token | On |

## Roles

Assign to the dedicated scope (*Scope → Assign role*) the roles an API the portal calls reads from the token. With Full scope allowed off, a role not assigned there never reaches the token.

| API | Roles |
| --- | --- |
| procurement-hub | The client roles of `procurement-hub-api` named in its `ALLOWED_ROLES`, `PURCHASER_ROLES` and `RECEIVER_ROLES`. Without them the widget says the user has no access, or leaves out purchasing and receiving work. |
| partbook | The client roles of `partbook-api` named in its `ALLOWED_ROLES`, if set. Without them its results are left out of the search. |
| Scrollback | The roles named in its `ALLOWED_ROLES`, if set. Leave its `ADMIN_ROLES` out: the search then shows admins what members see. |

procurement-hub must be v0.3.0 or later, and its `MEMBERSHIP_SYNC_CLIENTS` must not list the portal's client. Older versions sync team memberships from every token they receive ([Team6083/procurement-hub#149](https://github.com/Team6083/procurement-hub/issues/149)): the portal's token lacks the claims the role-mapping rules match, so the sync would drop the user's team memberships and batch assignments.

## Content API

The portal's own API checks the portal's access token. It needs a client to be the audience and to hold its roles:

| Setting | Value |
| --- | --- |
| Client ID | e.g. `portal-api`; the build variable `OIDC_AUDIENCE` names it |
| Client authentication | On, with no flows enabled: it only names the audience and holds roles |
| Client role | `admin`, for those who manage the home page's content |

Assign `portal-api` → `admin` to the portal's dedicated scope (*Scope → Assign role*) and to the admins, through a group. `ADMIN_ROLES` is then `<client ID>:admin`, e.g. `portal-api:admin` ([configuration.md](configuration.md#worker-settings)).

For people who post news but shouldn't change the services, add a `news` role to `portal-api` the same way, assign it through a group, and set `NEWS_ROLES` to `portal-api:news`. They get a News link to `/news`; admins get both pages.

A realm role named in an item's `audience.roles` also has to be assigned to the dedicated scope, or it never reaches the token and the item shows to admins only. Groups need no assignment.

The Worker fetches the realm's keys (JWKS) when it first checks a token, again after 10 minutes, and when it meets a key it doesn't know, but never twice within a minute. Workers run in many isolates, each with its own copy, so Keycloak sees that once a minute per isolate, not once in all. When it cannot get keys, the API answers `503 upstream_unavailable`, not `401`, so the portal doesn't sign the user out.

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
