// The team's HTTP API conventions: the error format, request bodies,
// If-Match and the headers every response carries.

import type { z } from "zod";

import { fieldErrors, type FieldError } from "../src/content-schema";

/** An error the API answers with, in the team's format. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const invalidFields = (fields: FieldError[]) =>
  new HttpError(400, "invalid_request", "The request is not valid", { fields });

export function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { ...init, headers });
}

export function errorResponse(error: HttpError): Response {
  const body = {
    error: { code: error.code, message: error.message, ...(error.details && { details: error.details }) },
  };
  return json(body, { status: error.status, headers: { "Cache-Control": "no-store", ...error.headers } });
}

/** At most 1 MiB, the team's default. */
export const MAX_BODY_BYTES = 1024 * 1024;

/** The JSON body, checked against the schema; 400 (not JSON, or invalid) or 413 (over 1 MiB) otherwise. */
export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  const type = request.headers.get("Content-Type") ?? "";
  if (!/^application\/json\b/i.test(type)) {
    throw invalidFields([{ field: "Content-Type", code: "invalid", message: "Send application/json" }]);
  }
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw tooLarge();
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_BODY_BYTES) throw tooLarge();
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalidFields([{ field: "", code: "invalid", message: "The body is not valid JSON" }]);
  }
  const result = schema.safeParse(raw);
  if (!result.success) throw invalidFields(fieldErrors(result.error));
  return result.data;
}

const tooLarge = () =>
  new HttpError(413, "payload_too_large", "The request body is larger than 1 MiB", { limitBytes: MAX_BODY_BYTES });

export const etag = (version: number) => `"${version}"`;

/**
 * The version If-Match names, or why it can't be used: missing or `*` is 428,
 * a weak tag is 412 (weak never matches), anything malformed or a list is 400.
 */
export function requireIfMatch(request: Request): number {
  const header = request.headers.get("If-Match");
  if (header === null || header.trim() === "*") {
    throw new HttpError(428, "if_match_required", "Send If-Match with the ETag you read");
  }
  const value = header.trim();
  if (/^W\/"[^"]*"$/.test(value)) {
    throw new HttpError(412, "version_conflict", "A weak ETag never matches; send the strong ETag");
  }
  const match = /^"(\d{1,15})"$/.exec(value);
  if (!match) {
    if (/^"[^"]*"$/.test(value)) {
      // A well-formed tag this API never gave out: it can't match.
      throw new HttpError(412, "version_conflict", "The resource has changed since you read it");
    }
    throw invalidFields([
      { field: "If-Match", code: "invalid", message: "Send one strong ETag in quotes, such as \"3\"" },
    ]);
  }
  return Number(match[1]);
}

export const versionConflict = (current: number) =>
  new HttpError(412, "version_conflict", "The resource has changed since you read it", undefined, {
    ETag: etag(current),
  });

const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/** The caller's X-Request-ID when it is sane, else a new one. */
export function requestIdOf(request: Request): string {
  const given = request.headers.get("X-Request-ID");
  return given && REQUEST_ID.test(given) ? given : crypto.randomUUID();
}

/** The headers every response carries, errors included. */
export function withCommonHeaders(
  response: Response,
  { requestId, version, commit }: { requestId: string; version: string; commit: string },
): Response {
  const out = new Response(response.body, response);
  out.headers.set("X-App-Version", version);
  out.headers.set("X-App-Commit", commit);
  out.headers.set("X-Request-ID", requestId);
  out.headers.set("X-Content-Type-Options", "nosniff");
  return out;
}
