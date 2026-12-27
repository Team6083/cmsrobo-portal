// partbook's part and company search. Its web app is SupplyHub.

import { z } from "zod";

import { HITS_PER_KIND, type SearchPage, type SearchRequest } from "../search/types";
import { appLink, getParsed } from "./api";

const PartsSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string(), description: z.string() })),
  nextCursor: z.string().nullable(),
});

const CompaniesSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string(), aliases: z.array(z.string()) })),
  nextCursor: z.string().nullable(),
});

/** Active parts whose name, manufacturer part number or supplier SKU has the query in it. */
export async function searchParts({ baseUrl, appUrl, tokens, query, signal }: SearchRequest): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(HITS_PER_KIND) });
  const page = await getParsed(new URL(`/api/v1/parts?${params}`, baseUrl).href, PartsSchema, tokens, signal);
  return {
    hits: page.items.map((part) => ({
      id: part.id,
      title: part.name,
      detail: part.description || undefined,
      href: appLink(appUrl, `parts/${encodeURIComponent(part.id)}`),
    })),
    moreHref: page.nextCursor ? appLink(appUrl, `parts?${new URLSearchParams({ q: query })}`) : undefined,
  };
}

/** Manufacturers and suppliers, by name or alias. */
export async function searchCompanies({ baseUrl, appUrl, tokens, query, signal }: SearchRequest): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(HITS_PER_KIND) });
  const page = await getParsed(new URL(`/api/v1/companies?${params}`, baseUrl).href, CompaniesSchema, tokens, signal);
  return {
    hits: page.items.map((company) => ({
      id: company.id,
      title: company.name,
      detail: company.aliases.join(", ") || undefined,
      href: appLink(appUrl, `companies/${encodeURIComponent(company.id)}`),
    })),
    moreHref: page.nextCursor ? appLink(appUrl, `companies?${new URLSearchParams({ q: query })}`) : undefined,
  };
}
