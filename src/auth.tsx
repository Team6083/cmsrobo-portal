import type { ReactNode } from "react";
import { WebStorageStateStore, type User } from "oidc-client-ts";
import { AuthProvider as OidcProvider, useAuth } from "react-oidc-context";
import { useLocation, useNavigate } from "react-router";

import { useRuntimeConfig } from "./config";

/** Where Keycloak sends the browser back after sign-in. */
export const CALLBACK_PATH = "auth/callback";

function appUrl(path = ""): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).href;
}

/**
 * Only an in-app path may be restored after sign-in: it starts with a single
 * "/", never "//" or a full URL; anything else goes home.
 */
export function safeReturnPath(state: unknown): string {
  if (typeof state !== "string" || !state.startsWith("/") || state.startsWith("//")) return "/";
  if (state.startsWith("/\\")) return "/";
  return state;
}

/** Keycloak sign-in for the whole app; needs the runtime config. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { oidc } = useRuntimeConfig();
  const navigate = useNavigate();

  // The provider builds its UserManager once, from the first render's props.
  return (
    <OidcProvider
      authority={oidc.authority}
      client_id={oidc.clientId}
      scope={oidc.scope}
      redirect_uri={appUrl(CALLBACK_PATH)}
      post_logout_redirect_uri={appUrl()}
      // Renew with the refresh token only; no session-check iframe.
      automaticSilentRenew
      monitorSession={false}
      userStore={new WebStorageStateStore({ store: window.sessionStorage })}
      skipSigninCallback={!window.location.pathname.endsWith(`/${CALLBACK_PATH}`)}
      onSigninCallback={(user: User | undefined) => {
        void navigate(safeReturnPath(user?.state), { replace: true });
      }}
    >
      {children}
    </OidcProvider>
  );
}

/** Starts sign-in and comes back to the current page afterwards. */
export function useSignIn() {
  const auth = useAuth();
  const location = useLocation();
  return () =>
    auth.signinRedirect({ state: `${location.pathname}${location.search}${location.hash}` });
}

/** Signs out at Keycloak and comes back to the home page. */
export function useSignOut() {
  const auth = useAuth();
  return () => auth.signoutRedirect({ id_token_hint: auth.user?.id_token });
}
