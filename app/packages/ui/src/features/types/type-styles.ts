// How each entity type looks: its colour (dot, chip) and its icon.
//
// Types store a colour name and an icon name (see TYPE_COLORS and TYPE_ICONS in the shared model).
// Tailwind only generates classes it can see written out in full, so every class is spelled out here.
import type { TypeColor, TypeIconName } from "@workspace/shared/model";
import {
  BookOpenIcon,
  Building2Icon,
  CalendarDaysIcon,
  CarIcon,
  CastleIcon,
  CrownIcon,
  FlagIcon,
  GemIcon,
  KeyIcon,
  LightbulbIcon,
  MapPinIcon,
  MusicIcon,
  PackageIcon,
  PawPrintIcon,
  ScrollIcon,
  ShieldIcon,
  ShipIcon,
  SparklesIcon,
  SwordsIcon,
  TagIcon,
  UserRoundIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

export type TypeColorClasses = {
  /** The small dot next to a type's name in the sidebar. */
  dot: string;
  /** A chip: the entity's name on a tinted background. */
  chip: string;
  /** The text colour on its own, for the chip's icon. */
  text: string;
};

// The Figma file uses the 400 shade for dots and 100/600 for chips. "green" is emerald, as in the design.
export const TYPE_COLOR_CLASSES: Record<TypeColor, TypeColorClasses> = {
  violet: {
    dot: "bg-violet-400",
    chip: "bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300",
    text: "text-violet-600 dark:text-violet-300",
  },
  orange: {
    dot: "bg-orange-400",
    chip: "bg-orange-100 text-orange-600 dark:bg-orange-950 dark:text-orange-300",
    text: "text-orange-600 dark:text-orange-300",
  },
  green: {
    dot: "bg-emerald-400",
    chip: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300",
    text: "text-emerald-600 dark:text-emerald-300",
  },
  blue: {
    dot: "bg-blue-400",
    chip: "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-300",
    text: "text-blue-600 dark:text-blue-300",
  },
  pink: {
    dot: "bg-pink-400",
    chip: "bg-pink-100 text-pink-600 dark:bg-pink-950 dark:text-pink-300",
    text: "text-pink-600 dark:text-pink-300",
  },
  teal: {
    dot: "bg-teal-400",
    chip: "bg-teal-100 text-teal-600 dark:bg-teal-950 dark:text-teal-300",
    text: "text-teal-600 dark:text-teal-300",
  },
  amber: {
    dot: "bg-amber-400",
    chip: "bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-300",
    text: "text-amber-600 dark:text-amber-300",
  },
  red: {
    dot: "bg-red-400",
    chip: "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300",
    text: "text-red-600 dark:text-red-300",
  },
  slate: {
    dot: "bg-neutral-400",
    chip: "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300",
    text: "text-neutral-600 dark:text-neutral-300",
  },
};

export const TYPE_ICON_COMPONENTS: Record<TypeIconName, LucideIcon> = {
  user: UserRoundIcon,
  users: UsersIcon,
  calendar: CalendarDaysIcon,
  "map-pin": MapPinIcon,
  building: Building2Icon,
  castle: CastleIcon,
  flag: FlagIcon,
  crown: CrownIcon,
  shield: ShieldIcon,
  sword: SwordsIcon,
  gem: GemIcon,
  package: PackageIcon,
  key: KeyIcon,
  scroll: ScrollIcon,
  book: BookOpenIcon,
  sparkles: SparklesIcon,
  "paw-print": PawPrintIcon,
  ship: ShipIcon,
  car: CarIcon,
  music: MusicIcon,
  lightbulb: LightbulbIcon,
  tag: TagIcon,
};

/** The colour classes for a colour name, falling back to grey for one this build doesn't know. */
export function typeColorClasses(color: string): TypeColorClasses {
  const knownClasses = TYPE_COLOR_CLASSES[color as TypeColor] as TypeColorClasses | undefined;
  return knownClasses ?? TYPE_COLOR_CLASSES.slate;
}

/** The icon for an icon name, falling back to a tag for one this build doesn't know. */
export function typeIconComponent(icon: string): LucideIcon {
  const knownIcon = TYPE_ICON_COMPONENTS[icon as TypeIconName] as LucideIcon | undefined;
  return knownIcon ?? TagIcon;
}
