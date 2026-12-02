// Build target, set by build.mjs through esbuild `define`. Defaults to the claude.ai artifact,
// which is also what the Node unit tests see.

/* global __NND_TARGET__ */
export const TARGET = typeof __NND_TARGET__ === "string" ? __NND_TARGET__ : "artifact";
export const IS_ANDROID = TARGET === "android";
