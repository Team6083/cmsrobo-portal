import { useEffect, type ReactNode } from "react";
import { WebStorageStateStore, type User } from "oidc-client-ts";
import { AuthProvider as OidcProvider, hasAuthParams, useAuth } from "react-oidc-context";
import { useLocation, useNavigate } from "react-router";

import { useRuntimeConfig } from "./config";
import { clearStoredContent } from "./integrations/content";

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

/** Set in sessionStorage once this tab has tried to sign in on its own. */
export const AUTO_SIGN_IN_KEY = "portal.autoSignIn";

/**
 * Keycloak's answers to prompt=none when it would have to show a page: the
 * user has no SSO session there, so stay signed out.
 */
const INTERACTION_ERRORS = new Set([
  "login_required",
  "interaction_required",
  "consent_required",
  "account_selection_required",
]);

/**
 * The page to go back to when sign-in without a prompt found no SSO session,
 * or undefined for any other error, which the callback page shows.
 */
export function silentSignInFallback(error: unknown): string | undefined {
  const inner = (error as { innerError?: unknown } | undefined)?.innerError;
  if (typeof inner !== "object" || inner === null) return undefined;
  const { error: code, state } = inner as { error?: unknown; state?: unknown };
  if (typeof code !== "string" || !INTERACTION_ERRORS.has(code)) return undefined;
  return safeReturnPath(state);
}

/**
 * Signs in without a click: once per tab, it sends the browser to Keycloak with
 * prompt=none. With an SSO session there it comes straight back signed in;
 * without one Keycloak answers login_required and the page stays signed out.
 * A top-level redirect, not a check-sso iframe. Until it leaves, the children
 * stay hidden so the signed-out page doesn't flash.
 */
export function AutoSignIn({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  const shouldTry =
    !auth.isLoading &&
    !auth.isAuthenticated &&
    !auth.activeNavigator &&
    !auth.error &&
    !hasAuthParams() &&
    !window.location.pathname.endsWith(`/${CALLBACK_PATH}`) &&
    window.sessionStorage.getItem(AUTO_SIGN_IN_KEY) === null;

  useEffect(() => {
    if (!shouldTry) return;
    window.sessionStorage.setItem(AUTO_SIGN_IN_KEY, "1");
    void auth.signinRedirect({
      prompt: "none",
      state: `${location.pathname}${location.search}${location.hash}`,
    });
  }, [shouldTry, auth, location]);

  if (shouldTry || auth.activeNavigator === "signinRedirect") return fallback;
  return children;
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

/**
 * The signed-in person's Keycloak username, for a service's address
 * (serviceHref). Undefined once the session has expired: `user` may still be
 * there then, but the links should be a visitor's.
 */
export function useUsername(): string | undefined {
  const { isAuthenticated, user } = useAuth();
  return isAuthenticated ? user?.profile.preferred_username : undefined;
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
  return () => {
    // What this person could see stays behind otherwise, for the next one on this browser.
    clearStoredContent();
    return auth.signoutRedirect({ id_token_hint: auth.user?.id_token });
  };
}
