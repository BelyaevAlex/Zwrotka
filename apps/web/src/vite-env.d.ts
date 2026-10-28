/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the BottleMap API used by the developer portal. */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
