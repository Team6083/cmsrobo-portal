// What the admin forms edit, and how it turns into the API's shapes and
// back. The forms edit text as English and Chinese side by side, and roles
// and groups as text; the API's own zod schemas check the result, so the
// forms apply exactly the server's rules.

import type { FieldErrors, FieldValues, Resolver } from "react-hook-form";
import type { z } from "zod";

import {
  fieldErrors,
  type AdminNews,
  type AdminServices,
  type FieldError,
  type LocalizedText,
  type Visibility,
} from "../content-schema";
import { iconNameFrom } from "./icon-search";

export type TextForm = { en: string; zh: string };
export type VisibilityForm = {
  visibility: Visibility;
  roles: string;
  groups: string;
};
export type CategoryForm = VisibilityForm & { id: string; name: TextForm };
export type ServiceForm = VisibilityForm & {
  url: string;
  name: TextForm;
  description: TextForm;
  note: TextForm;
  icon: string;
  beta: boolean;
  category: string;
};
export type ServicesForm = {
  categories: CategoryForm[];
  services: ServiceForm[];
};
export type NewsForm = VisibilityForm & {
  text: TextForm;
  date: string;
  url: string;
};

const ZH = "zh-TW";

export function textToForm(text: LocalizedText | undefined): TextForm {
  if (text === undefined) return { en: "", zh: "" };
  if (typeof text === "string") return { en: text, zh: "" };
  return { en: text.en ?? "", zh: text[ZH] ?? "" };
}

/** One language as a plain string (it shows in every language); both as an object. */
export function textFromForm({ en, zh }: TextForm): LocalizedText | undefined {
  const english = en.trim();
  const chinese = zh.trim();
  if (!english && !chinese) return undefined;
  if (!chinese) return english;
  if (!english) return { [ZH]: chinese };
  return { en: english, [ZH]: chinese };
}

type Audience = { roles?: string[]; groups?: string[] };

function visibilityToForm(item: {
  visibility: Visibility;
  audience?: Audience;
}): VisibilityForm {
  return {
    visibility: item.visibility,
    roles: (item.audience?.roles ?? []).join("\n"),
    groups: (item.audience?.groups ?? []).join("\n"),
  };
}

const lines = (value: string) =>
  value
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);

function visibilityFromForm({ visibility, roles, groups }: VisibilityForm) {
  if (visibility !== "restricted") return { visibility };
  const audience: Audience = {};
  if (lines(roles).length > 0) audience.roles = lines(roles);
  if (lines(groups).length > 0) audience.groups = lines(groups);
  return {
    visibility,
    audience: Object.keys(audience).length > 0 ? audience : undefined,
  };
}

/** Drops undefined keys: the API refuses nothing for them, but they read better. */
const compact = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;

export function servicesToForm(doc: Omit<AdminServices, "version">): ServicesForm {
  return {
    categories: doc.categories.map((category) => ({
      id: category.id,
      name: textToForm(category.name),
      ...visibilityToForm(category),
    })),
    services: doc.services.map((service) => ({
      url: service.url,
      name: textToForm(service.name),
      description: textToForm(service.description),
      note: textToForm(service.note),
      icon: service.icon ?? "",
      beta: service.beta,
      category: service.category ?? "",
      ...visibilityToForm(service),
    })),
  };
}

/** The body for PUT /api/v1/admin/services; the schema checks it. */
export function servicesFromForm(form: ServicesForm) {
  return {
    categories: form.categories.map((category) =>
      compact({
        id: category.id.trim(),
        name: textFromForm(category.name),
        ...visibilityFromForm(category),
      }),
    ),
    services: form.services.map((service) =>
      compact({
        url: service.url.trim(),
        name: textFromForm(service.name),
        description: textFromForm(service.description),
        note: textFromForm(service.note),
        icon: iconNameFrom(service.icon) || undefined,
        beta: service.beta,
        category: service.category || undefined,
        ...visibilityFromForm(service),
      }),
    ),
  };
}

export const emptyService = (): ServiceForm => ({
  url: "",
  name: { en: "", zh: "" },
  description: { en: "", zh: "" },
  note: { en: "", zh: "" },
  icon: "",
  beta: false,
  category: "",
  visibility: "public",
  roles: "",
  groups: "",
});

export const emptyCategory = (): CategoryForm => ({
  id: "",
  name: { en: "", zh: "" },
  visibility: "public",
  roles: "",
  groups: "",
});

export function newsToForm(item?: AdminNews): NewsForm {
  return {
    text: textToForm(item?.text),
    date: item?.date ?? new Date().toISOString().slice(0, 10),
    url: item?.url ?? "",
    ...(item
      ? visibilityToForm(item)
      : { visibility: "public" as const, roles: "", groups: "" }),
  };
}

export function newsFromForm(form: NewsForm) {
  return compact({
    text: textFromForm(form.text),
    date: form.date,
    url: form.url.trim() || undefined,
    ...visibilityFromForm(form),
  });
}

/**
 * Where in the form an API field error belongs: text errors go to the
 * English box (or the Chinese one), audience errors to the roles box.
 */
export function formPath(field: string): string {
  const path = field.replace(/\[(\d+)\]/g, ".$1");
  return path
    .replace(/\.(name|description|note|text)(\.en)?$/, ".$1.en")
    .replace(/\.(name|description|note|text)\.zh-TW$/, ".$1.zh")
    .replace(/^(name|description|note|text)(\.en)?$/, "$1.en")
    .replace(/^(name|description|note|text)\.zh-TW$/, "$1.zh")
    .replace(/(^|\.)audience\.groups(\.\d+)?$/, "$1groups")
    .replace(/(^|\.)audience(\.roles(\.\d+)?)?$/, "$1roles");
}

/** react-hook-form's nested errors from the API's field errors. */
export function toFormErrors(errors: FieldError[]): FieldErrors {
  const out: Record<string, unknown> = {};
  for (const error of errors) {
    const parts = formPath(error.field).split(".").filter(Boolean);
    if (parts.length === 0) continue;
    let node = out;
    parts.slice(0, -1).forEach((part, i) => {
      const nextIsIndex = /^\d+$/.test(parts[i + 1]);
      node[part] ??= nextIsIndex ? [] : {};
      node = node[part] as Record<string, unknown>;
    });
    const last = parts.at(-1)!;
    node[last] ??= { type: error.code, message: error.message };
  }
  return out as FieldErrors;
}

/** A resolver that converts the form and checks it with the API's own schema. */
export function schemaResolver<F extends FieldValues, S extends z.ZodType>(
  convert: (form: F) => unknown,
  schema: S,
): Resolver<F, unknown, z.infer<S>> {
  return async (values) => {
    const result = schema.safeParse(convert(values));
    if (result.success) return { values: result.data, errors: {} };
    return {
      values: {},
      errors: toFormErrors(fieldErrors(result.error)) as FieldErrors<F>,
    };
  };
}

// ---- The services list: grouped by category, as the home page shows it ----

/** The group of services with no category, or one that names no category. */
export const NO_CATEGORY = "__none__";

/** The groups in the order they show: each category's ID, then no category. */
export function groupKeys(categories: CategoryForm[]): string[] {
  const ids = categories.map((category) => category.id.trim()).filter(Boolean);
  return [...new Set(ids), NO_CATEGORY];
}

/** The services' indexes in each group, in list order. */
export function groupedIndexes(services: ServiceForm[], keys: string[]): Map<string, number[]> {
  const groups = new Map(keys.map((key) => [key, [] as number[]]));
  services.forEach((service, index) => {
    const id = service.category.trim();
    (groups.get(id) ?? groups.get(NO_CATEGORY)!).push(index);
  });
  return groups;
}

/**
 * The services after moving one, given by its group and position there, to a
 * position in a group (its end without one). The list comes back in group
 * order, and the moved service takes its new group's category; moved out to
 * Other, it keeps who may see it (withoutCategory).
 */
export function moveService(
  services: ServiceForm[],
  keys: string[],
  from: { group: string; index: number },
  to: { group: string; index?: number },
  categories: CategoryForm[] = [],
): ServiceForm[] {
  const groups = groupedIndexes(services, keys);
  const source = groups.get(from.group);
  const target = groups.get(to.group);
  if (!source || !target || from.index < 0 || from.index >= source.length) return services;
  const [moved] = source.splice(from.index, 1);
  target.splice(Math.min(to.index ?? target.length, target.length), 0, moved);
  const place = (service: ServiceForm, key: string): ServiceForm => {
    if (key !== NO_CATEGORY) return { ...service, category: key };
    // Out to Other: keep who may see it rather than turning public.
    const left = categories.find((category) => category.id.trim() === from.group);
    return withoutCategory(service, left);
  };
  return keys.flatMap((key) =>
    groups.get(key)!.map((index) => (index === moved && key !== from.group ? place(services[index], key) : services[index])),
  );
}

/** A category ID from its English heading: lowercase letters, digits and dashes. */
export function categoryIdFrom(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** An ID no category in the list has yet, starting from a wanted one. */
export function uniqueCategoryId(wanted: string, taken: string[]): string {
  const base = wanted || "category";
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`;
  }
}

const VISIBILITY_RANK: Record<Visibility, number> = { public: 0, signed_in: 1, restricted: 2 };

/**
 * Who may see a service on the home page, with its category: a viewer needs
 * both permissions (worker/visibility.ts), so a narrower category wins, and a
 * public service in a category follows it ("use the category's").
 * "category": the category's setting is what counts; "both": both are
 * restricted, and a viewer must be in each audience.
 */
export function effectiveVisibility(
  service: VisibilityForm,
  category: VisibilityForm | undefined,
): { shown: VisibilityForm; by: "service" | "category" | "both" } {
  if (!category) return { shown: service, by: "service" };
  const own = VISIBILITY_RANK[service.visibility];
  const parent = VISIBILITY_RANK[category.visibility];
  if (parent > own || service.visibility === "public") return { shown: category, by: "category" };
  if (service.visibility === "restricted" && category.visibility === "restricted") {
    return { shown: service, by: "both" };
  }
  return { shown: service, by: "service" };
}

/**
 * A service taken out of its category, keeping who may see it: one that
 * followed a narrower category takes that category's setting, so it doesn't
 * turn public. When both were restricted it keeps its own audience.
 */
export function withoutCategory(service: ServiceForm, category: CategoryForm | undefined): ServiceForm {
  const left = { ...service, category: "" };
  const { shown, by } = effectiveVisibility(service, category);
  if (by !== "category") return left;
  return { ...left, visibility: shown.visibility, roles: shown.roles, groups: shown.groups };
}

/** Why a category ID can't be used, if it can't: blank, or another category's. */
export function categoryIdProblem(id: string, others: string[]): "required" | "duplicate" | undefined {
  const trimmed = id.trim();
  if (!trimmed) return "required";
  if (others.some((other) => other.trim() === trimmed)) return "duplicate";
  return undefined;
}
