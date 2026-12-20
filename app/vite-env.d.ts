interface ImportMetaEnv {
  /** The git commit this build came from; set by CI. */
  readonly VITE_COMMIT_SHA?: string;
}
