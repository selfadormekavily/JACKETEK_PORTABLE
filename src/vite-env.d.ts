/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Meta Pixel / dataset ID (public). Unset: no Meta tracking. */
  readonly VITE_META_PIXEL_ID?: string;
}
