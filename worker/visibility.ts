// Who may see what. Filtering happens here, on the server: what a caller may
// not see never leaves the Worker, and responses don't say what was left out
// or why.

import type {
  Audience,
  NewsResponse,
  PublicService,
  ServicesDocument,
  ServicesResponse,
  Visibility,
} from "../src/content-schema";
import { oldFromLucide } from "../src/old-icons";
import { isLucideIcon } from "../src/services-document";
import { hasAnyRole, inAnyGroup, type Viewer } from "./auth";
import type { StoredNews } from "./store";

type Visible = { visibility: Visibility; audience?: Audience };

/**
 * public: everyone. signed_in: signed in and passing ALLOWED_ROLES.
 * restricted: passing ALLOWED_ROLES too, and one of the audience's roles or
 * groups. Admins see everything.
 */
export function canSee(item: Visible, viewer: Viewer | undefined): boolean {
  if (item.visibility === "public") return true;
  if (!viewer) return false;
  if (viewer.isAdmin) return true;
  // ALLOWED_ROLES gates every signed-in item; the audience narrows it further.
  if (!viewer.allowed) return false;
  if (item.visibility === "signed_in") return true;
  const audience = item.audience ?? {};
  return hasAnyRole(viewer.roles, audience.roles ?? []) || inAnyGroup(viewer.groups, audience.groups ?? []);
}

/**
 * The services the viewer may see, and the categories that still have one. A
 * service in a category needs both its own and its category's permission. A
 * page from before Lucide names refuses any but the old ones, so it gets those.
 */
export function visibleServices(doc: ServicesDocument, viewer: Viewer | undefined, lucideIcons = true): ServicesResponse {
  const categories = new Map(doc.categories.map((category) => [category.id, category]));
  const services: PublicService[] = doc.services
    .filter((service) => {
      if (!canSee(service, viewer)) return false;
      const category = service.category === undefined ? undefined : categories.get(service.category);
      return !category || canSee(category, viewer);
    })
    .map((service) => {
      // Who may see it is for admins: a viewer gets the item alone.
      const shown: Omit<typeof service, "visibility" | "audience"> & Partial<typeof service> = { ...service };
      delete shown.visibility;
      delete shown.audience;
      if (shown.icon !== undefined) {
        // Without a name for it (Lucide has dropped it since, or it is new to
        // an older page), the page shows its default.
        const icon = lucideIcons ? (isLucideIcon(shown.icon) ? shown.icon : undefined) : oldFromLucide(shown.icon);
        if (icon === undefined) delete shown.icon;
        else shown.icon = icon;
      }
      return shown;
    });
  const used = new Set(services.map((service) => service.category));
  return {
    categories: doc.categories
      .filter((category) => used.has(category.id))
      .map(({ id, name }) => ({ id, name })),
    services,
  };
}

/** How many news items GET /api/v1/news gives. */
export const NEWS_SHOWN = 5;

/** The newest items the viewer may see, from the newest items stored. */
export function visibleNews(items: StoredNews[], viewer: Viewer | undefined): NewsResponse {
  return {
    items: items
      .filter((item) => canSee(item, viewer))
      .slice(0, NEWS_SHOWN)
      .map(({ id, text, date, url }) => ({ id, text, date, ...(url !== undefined && { url }) })),
  };
}
