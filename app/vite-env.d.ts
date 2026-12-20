interface ImportMetaEnv {
  /** The git commit this build came from; set by CI. */
  readonly VITE_COMMIT_SHA?: string;
  /** ISO time the build ran; set by CI. */
  readonly VITE_BUILD_DATE?: string;
}
