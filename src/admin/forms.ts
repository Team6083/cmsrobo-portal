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
  type ServiceIcon,
  type Visibility,
} from "../content-schema";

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
  icon: ServiceIcon | "";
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

export function servicesToForm(doc: AdminServices): ServicesForm {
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
        icon: service.icon || undefined,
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
