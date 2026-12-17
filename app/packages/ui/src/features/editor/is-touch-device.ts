/** Phones and tablets: they get the mobile editing bar instead of keyboard shortcuts. */
export function isTouchDevice() {
  return window.matchMedia("(pointer: coarse)").matches;
}
