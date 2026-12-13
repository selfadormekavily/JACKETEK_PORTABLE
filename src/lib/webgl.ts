import { useSyncExternalStore } from "react";

let supported: boolean | undefined;

/**
 * Whether this browser can create a WebGL context. Checked once and
 * cached; lets 3D components fall back gracefully instead of crashing.
 */
export function canUseWebGL() {
  if (supported !== undefined) return supported;
  try {
    const canvas = document.createElement("canvas");
    supported = Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    supported = false;
  }
  return supported;
}

const noopSubscribe = () => () => {};

/** canUseWebGL() for rendering: false on the server and during hydration, then the real answer. */
export function useWebGL(): boolean {
  return useSyncExternalStore(noopSubscribe, canUseWebGL, () => false);
}

/**
 * Whether to show the 3D jacket's loading placeholder: assumed yes on the server and while hydrating
 * (so the prerendered page already holds the jacket's place), then the real check.
 */
export function useWebGLPlaceholder(): boolean {
  return useSyncExternalStore(noopSubscribe, canUseWebGL, () => true);
}
