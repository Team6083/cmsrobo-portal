// What each kind of system adds to the search. To add a system: write its
// adapter in src/integrations/, name its type in SEARCH_SOURCE_TYPES
// (src/config-schema.ts) and list what it finds here.

import type { SearchSourceType } from "../config";
import { searchCompanies, searchParts } from "../integrations/partbook";
import { searchBatches, searchVendorOrders } from "../integrations/procurement-hub";
import { searchMessages } from "../integrations/scrollback";
import { searchWikiPages } from "../integrations/wikijs";
import type { SearchPage, SearchRequest } from "./types";

export type SearchKind = {
  /** Its heading, under search.kinds in the locales. */
  label: "parts" | "companies" | "batches" | "vendorOrders" | "messages" | "wikiPages";
  /** A Lucide icon. */
  icon: string;
  search: (request: SearchRequest) => Promise<SearchPage>;
};

export const SEARCH_KINDS: Record<SearchSourceType, SearchKind[]> = {
  partbook: [
    { label: "parts", icon: "cog", search: searchParts },
    { label: "companies", icon: "factory", search: searchCompanies },
  ],
  "procurement-hub": [
    { label: "batches", icon: "shopping-cart", search: searchBatches },
    { label: "vendorOrders", icon: "receipt-text", search: searchVendorOrders },
  ],
  scrollback: [{ label: "messages", icon: "message-square", search: searchMessages }],
  wikijs: [{ label: "wikiPages", icon: "book-open", search: searchWikiPages }],
};
