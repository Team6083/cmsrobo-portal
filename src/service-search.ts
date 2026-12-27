// Finding services on the home page by what is typed in its search box.

import type { LocalizedText } from "./content-schema";
import type { ServiceGroup } from "./service-groups";

/** Ignores case and full-width forms, which Chinese input methods type. */
const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

const allLanguages = (text: LocalizedText | undefined): string[] => {
  if (text === undefined) return [];
  return typeof text === "string" ? [text] : Object.values(text);
};

/**
 * The groups with only the services that match every word typed, in the same
 * order, without the groups left empty. A word may be in the service's name,
 * description or note or its category's name, in any language: people know a
 * service by either name.
 */
export function searchServices(groups: ServiceGroup[], typed: string): ServiceGroup[] {
  const words = normalize(typed).split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map((group) => ({
      ...group,
      services: group.services.filter((service) => {
        const text = normalize(
          [service.name, service.description, service.note, group.category?.name].flatMap(allLanguages).join("\n"),
        );
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.services.length > 0);
}
