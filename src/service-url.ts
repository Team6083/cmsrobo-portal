// A service's address may carry who is signed in, so a link can hand the
// service a sign-in hint. Shared by the SPA and the Worker's validation; no
// DOM or Workers APIs here.

/** Stands for the signed-in person's Keycloak username. */
export const USERNAME_PLACEHOLDER = "{username}";

const count = (value: string) => value.split(USERNAME_PLACEHOLDER).length - 1;

/**
 * Whether the username, if the address has it at all, is only in the query:
 * anywhere else it could change which site or page the link opens. An address
 * that isn't a URL passes; that is another check's problem.
 */
export function usernameOnlyInQuery(url: string): boolean {
  if (!url.includes(USERNAME_PLACEHOLDER)) return true;
  try {
    return count(new URL(url).search) === count(url);
  } catch {
    return true;
  }
}

/**
 * The address to open: with the username filled in, or, when there is none
 * (signed out), without the query parameters that need it. Only the query is
 * touched: an address saved before the API refused the placeholder elsewhere
 * keeps opening the same page.
 */
export function serviceHref(url: string, username: string | undefined): string {
  if (!url.includes(USERNAME_PLACEHOLDER)) return url;
  const target = new URL(url);
  if (!target.search.includes(USERNAME_PLACEHOLDER)) return url;
  const parameters = target.search.slice(1).split("&");
  target.search = (
    username
      ? parameters.map((parameter) => parameter.replaceAll(USERNAME_PLACEHOLDER, encodeURIComponent(username)))
      : parameters.filter((parameter) => !parameter.includes(USERNAME_PLACEHOLDER))
  ).join("&");
  return target.href;
}
