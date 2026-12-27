import type { PublicCategory, PublicService } from "./content-schema";

export type ServiceGroup = { category?: PublicCategory; services: PublicService[] };

/**
 * Services under their categories, in the categories' order, leaving out empty
 * ones; those without a category come last. With no category in use, one
 * group without a heading.
 */
export function groupServices(
  services: PublicService[],
  categories: PublicCategory[],
): ServiceGroup[] {
  const groups: ServiceGroup[] = categories
    .map((category) => ({
      category,
      services: services.filter((service) => service.category === category.id),
    }))
    .filter((group) => group.services.length > 0);
  const rest = services.filter(
    (service) => !categories.some((category) => category.id === service.category),
  );
  if (rest.length > 0) groups.push({ services: rest });
  return groups;
}
