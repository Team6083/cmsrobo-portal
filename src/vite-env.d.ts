interface ImportMetaEnv {
  /** The git commit this build came from; set by CI. */
  readonly VITE_APP_COMMIT?: string;
  /** The release version without a leading v (e.g. 1.2.0); set by CI for releases. */
  readonly VITE_APP_VERSION?: string;
  /** ISO time the build ran; set by CI. */
  readonly VITE_BUILD_DATE?: string;
}
