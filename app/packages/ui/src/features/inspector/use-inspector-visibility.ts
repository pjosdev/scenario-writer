import { useState } from "react";

const INSPECTOR_COLLAPSED_STORAGE_KEY = "inspector-collapsed";

function readIsCollapsed() {
  try {
    return localStorage.getItem(INSPECTOR_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function storeIsCollapsed(isCollapsed: boolean) {
  try {
    localStorage.setItem(INSPECTOR_COLLAPSED_STORAGE_KEY, String(isCollapsed));
  } catch {
    // Storage can be off (private windows): the panel just won't remember.
  }
}

/** Whether the links panel is showing. Remembered on this device. */
export function useInspectorVisibility() {
  const [isOpen, setIsOpen] = useState(() => !readIsCollapsed());

  function open() {
    storeIsCollapsed(false);
    setIsOpen(true);
  }

  function collapse() {
    storeIsCollapsed(true);
    setIsOpen(false);
  }

  return { isOpen, open, collapse };
}
