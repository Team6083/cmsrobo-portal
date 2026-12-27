import type { TokenSource } from "../integrations/api";

/** One thing another system found. */
export type SearchHit = {
  id: string;
  title: string;
  /** A second line that tells hits with similar titles apart. */
  detail?: string;
  /** When it happened, for what is known by its time. */
  at?: Date;
  /** Its page in that system's web app. */
  href: string;
};

export type SearchPage = {
  hits: SearchHit[];
  /** That system's own list of everything found, when there is more than hits. */
  moreHref?: string;
};

export type SearchRequest = {
  /** The API's base URL. */
  baseUrl: string;
  /** The web app the hits link into. */
  appUrl: string;
  tokens: TokenSource;
  query: string;
  signal?: AbortSignal;
};

/** How many hits each kind shows; the rest are in the system's own search. */
export const HITS_PER_KIND = 5;
