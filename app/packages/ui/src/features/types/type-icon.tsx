import { createElement } from "react";

import { typeIconComponent } from "./type-styles.ts";

/**
 * A type's lucide icon from its stored icon name. Rendered with createElement because the icon
 * component is looked up at render time (a `const Icon = ...; <Icon />` would look like a component
 * defined during render).
 */
export function TypeIcon({ icon, className }: { icon: string; className?: string }) {
  return createElement(typeIconComponent(icon), { className, "aria-hidden": true });
}
