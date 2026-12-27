// Scrollback's message search: Slack messages older than its MIN_MESSAGE_AGE,
// in the channels the user may read.

import { z } from "zod";

import { HITS_PER_KIND, type SearchPage, type SearchRequest } from "../search/types";
import { appLink, getParsed } from "./api";

const SearchSchema = z.object({
  messages: z.array(
    z.object({
      channel: z.string(),
      ts: z.string(),
      threadTs: z.string().optional(),
      text: z.string().optional(),
      files: z.array(z.object({ name: z.string() })).optional(),
    }),
  ),
  nextCursor: z.string().optional(),
});

/** A Slack message as one line of plain text: links and mentions by their label. */
export function plainText(mrkdwn: string): string {
  return mrkdwn
    .replace(/<([^<>|]+)(?:\|([^<>]*))?>/g, (_, target: string, label: string | undefined) => {
      if (target.startsWith("@")) return `@${(label ?? "").replace(/^@/, "") || "…"}`;
      if (target.startsWith("#")) return `#${label || "…"}`;
      if (target.startsWith("!")) return label || `@${target.slice(1).split("^")[0]}`;
      return label || target.replace(/^mailto:/, "");
    })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** appUrl is the workspace's page, https://<scrollback>/w/<key>/. */
export async function searchMessages({ baseUrl, appUrl, tokens, query, signal }: SearchRequest): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(HITS_PER_KIND) });
  const page = await getParsed(new URL(`/api/v1/search?${params}`, baseUrl).href, SearchSchema, tokens, signal);
  return {
    hits: page.messages.map(({ channel, ts, threadTs, text, files }) => {
      const thread = threadTs && threadTs !== ts ? `/t/${encodeURIComponent(threadTs)}` : "";
      return {
        id: `${channel}:${ts}`,
        title: plainText(text ?? "") || files?.map((file) => file.name).join(", ") || "…",
        at: new Date(Number(ts) * 1000),
        href: appLink(appUrl, `c/${encodeURIComponent(channel)}${thread}?ts=${encodeURIComponent(ts)}`),
      };
    }),
    moreHref: page.nextCursor ? appLink(appUrl, `search?${new URLSearchParams({ q: query })}`) : undefined,
  };
}
