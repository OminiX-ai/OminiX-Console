/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OMINIX_API_URL?: string;
  readonly VITE_OMINIX_API_KEY?: string;
  readonly VITE_OMINIX_DEFAULT_MODE?: 'demo' | 'live';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
