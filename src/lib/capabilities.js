// Device checks that decide how much motion to run (from interactive-3d-hero).
// "Low power" means the browser asked to save data, or the device reports very little memory or
// very few cores. Battery saver itself is not exposed to web pages, so this is a best-effort signal.

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const hasFinePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function isLowPower() {
  const nav = navigator;
  if (nav.connection?.saveData) return true;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) return true;
  return false;
}

/**
 * WebGL on a real GPU. A software renderer (SwiftShader, llvmpipe, Windows' Basic Render Driver:
 * blocklisted GPUs, VMs, remote desktops, headless browsers) counts as no WebGL: the live scene
 * would stall the main thread there, so the still stays instead.
 */
let webgl = null;
export function hasWebGL() {
  if (webgl === null) webgl = probeWebGL();
  return webgl;
}

function probeWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    // Firefox names the renderer directly; Chromium and Safari answer "WebKit WebGL" there.
    let renderer = String(gl.getParameter(gl.RENDERER) ?? '');
    if (/^webkit webgl$/i.test(renderer)) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? '');
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(renderer);
  } catch {
    return false;
  }
}

/** Full motion: custom cursor, live 3D. `appReduce` is the app's own Reduce animations setting. */
export const allowsRichMotion = (appReduce = false) => !appReduce && !prefersReducedMotion() && !isLowPower();
