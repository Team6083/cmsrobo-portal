import { ApiError, readApiError } from "@team6083/ui";
import { useAuth } from "react-oidc-context";

/** An API answered, but not in the shape the integration expects. */
export class UnexpectedResponseError extends Error {
  constructor(detail: string) {
    super(`Unexpected API response: ${detail}`);
    this.name = "UnexpectedResponseError";
  }
}

export type TokenSource = {
  /** The current access token, if signed in. */
  token: () => string | undefined;
  /** Renews with the refresh token and returns the new access token. */
  renew: () => Promise<string | undefined>;
};

/**
 * GETs JSON with the bearer token. On 401 it renews the token once and
 * retries; a second 401 is an ApiError (from @team6083/ui), not a new
 * sign-in, so a widget whose API rejects the portal's token can't send the
 * whole page round Keycloak.
 */
export async function getJson(url: string, tokens: TokenSource, signal?: AbortSignal): Promise<unknown> {
  const send = async (token: string | undefined) => {
    try {
      return await fetch(url, {
        headers: { Accept: "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      // CORS refusals land here too: the browser hides them as network errors.
      throw new ApiError(0, "network_error", "The API could not be reached");
    }
  };

  let response = await send(tokens.token());
  if (response.status === 401) {
    let renewed: string | undefined;
    try {
      renewed = await tokens.renew();
    } catch {
      renewed = undefined;
    }
    if (renewed) response = await send(renewed);
  }
  if (!response.ok) throw await readApiError(response);
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new UnexpectedResponseError("the body is not JSON");
  }
}

/** The signed-in user's tokens, for getJson. */
export function useTokenSource(): TokenSource {
  const auth = useAuth();
  return {
    token: () => auth.user?.access_token,
    renew: async () => (await auth.signinSilent())?.access_token,
  };
}
