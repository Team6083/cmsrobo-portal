# Contributing

## Setup

Develop on the Node version in `package.json` `engines`, the one CI uses.

```bash
npm ci
cp config.example.json config.local.json   # then edit it; it is not committed
npm run dev                                # http://localhost:5173
```

## Checks

CI runs all of these on every pull request; run them before you push.

```bash
npm run typecheck
npm run lint
npm test            # Vitest + Testing Library
npm run test:e2e    # Playwright, against the production build
```

The first `npm run test:e2e` needs a browser: `npx playwright install chromium`.
The end-to-end tests build the app with `e2e/app-config.json`, serve it with
the headers `scripts/write-config.mjs` writes, and fail on any CSP violation.
Sign-in runs against a stand-in Keycloak, so no realm is needed.

## Rules

- Nothing about the organization goes in the repository: its name, domains,
  services, Keycloak address and account IDs come from `config.json`. Only the
  GitHub owner (Team6083) may appear, in links to repositories.
- Every user-facing string is an i18n key, with text in both
  `src/i18n/locales/en.json` and `src/i18n/locales/zh-TW.json`.
- Use Chakra UI and the blocks from `@team6083/ui`, with semantic tokens
  (`fg.muted`, `brand.solid`) rather than raw colors.
- A new `config.json` field goes in `src/config-schema.ts`, with a test, and in
  `docs/configuration.md`. The app and `write-config.mjs` share those checks.
- A new key flow gets an end-to-end test in `e2e/`.

## Releases

Publish a GitHub Release with a new tag `vX.Y.Z` on `main` and generated
release notes; that moves the `release` branch to it, and Cloudflare deploys it
(see the README). A pre-release is not deployed. Write breaking changes and upgrade notes in
the release's description. There is no `CHANGELOG.md`.
