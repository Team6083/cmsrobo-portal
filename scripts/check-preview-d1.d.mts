// Types for check-preview-d1.mjs, which the build runs as plain JavaScript.

export declare function d1Ids(version: unknown): string[];
export declare function previewD1Problem(previewId: string | undefined, productionIds: string[]): string | undefined;
export declare function previewIdIn(jsonc: string): string | undefined;
