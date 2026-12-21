// The app's name and the web app manifest that makes it installable. The
// manifest is written by scripts/write-config.mjs at build time and served by
// scripts/dev-config.ts in `npm run dev`, from the same orgName as config.json.
// No imports: Node runs this file directly in write-config.mjs.

/** The product name, the same in every language. */
export const APP_NAME = "Portal";
/** The theme's brand.600 (Chakra blue.600), also the icon's background. */
export const THEME_COLOR = "#2563eb";

/** The title of the page and of the installed app. */
export function appTitle(orgName: string | undefined): string {
  return [APP_NAME, orgName].filter(Boolean).join(" · ");
}

/** The base path with one leading and one trailing slash. */
export function normalizeBasePath(basePath: string | undefined): string {
  const trimmed = (basePath ?? "").trim().replace(/^\/+|\/+$/g, "");
  return trimmed === "" ? "/" : `/${trimmed}/`;
}

export function webManifest({ orgName, basePath }: { orgName?: string; basePath?: string }) {
  const base = normalizeBasePath(basePath);
  return {
    id: base,
    name: appTitle(orgName),
    short_name: APP_NAME,
    start_url: base,
    scope: base,
    display: "standalone",
    theme_color: THEME_COLOR,
    background_color: "#ffffff",
    icons: [
      { src: `${base}icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}icon-512.png`, sizes: "512x512", type: "image/png" },
      { src: `${base}icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
