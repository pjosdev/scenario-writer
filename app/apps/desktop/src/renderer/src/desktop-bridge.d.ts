import type { DesktopBridge } from "../../preload/index";

// What the preload script exposes to the renderer.
declare global {
  interface Window {
    desktop: DesktopBridge;
  }
}
