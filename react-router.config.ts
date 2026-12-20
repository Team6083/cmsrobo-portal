import type { Config } from "@react-router/dev/config";

export default {
  appDirectory: "src",
  // A static SPA: index.html is rendered at build time; no server.
  ssr: false,
} satisfies Config;
