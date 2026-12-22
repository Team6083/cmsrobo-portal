// The `changes` of an audit record, as the team standard lists them:
// [{field, from, to}], from null when added, to null when removed, nested
// fields as JSON paths (items[2].name).

import { fieldPath } from "../src/content-schema";

export type Change = { field: string; from: unknown; to: unknown };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function auditChanges(from: unknown, to: unknown, path: (string | number)[] = []): Change[] {
  if (Array.isArray(from) && Array.isArray(to)) {
    const changes: Change[] = [];
    for (let i = 0; i < Math.max(from.length, to.length); i++) {
      changes.push(...auditChanges(from[i], to[i], [...path, i]));
    }
    return changes;
  }
  if (isObject(from) && isObject(to)) {
    const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])].sort();
    return keys.flatMap((key) => auditChanges(from[key], to[key], [...path, key]));
  }
  if (JSON.stringify(from) === JSON.stringify(to)) return [];
  return [{ field: fieldPath(path), from: from ?? null, to: to ?? null }];
}

/** Equal as JSON, with object keys in any order. */
export const sameContent = (a: unknown, b: unknown) => auditChanges(a, b).length === 0;
