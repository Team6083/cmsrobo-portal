import type { Plugin } from "vite";

/**
 * Emits version.json ({ commit }) with the client build so open pages can
 * notice a newer deployment. Production builds need VITE_APP_COMMIT.
 */
export function versionFile(): Plugin {
  let commit: string | undefined;
  let production = false;
  return {
    name: "version-file",
    apply: "build",
    configResolved(config) {
      commit = config.env.VITE_APP_COMMIT;
      production = config.isProduction;
    },
    buildStart() {
      if (!commit && production) throw new Error("VITE_APP_COMMIT is not set");
    },
    generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ commit }),
      });
    },
  };
}
