import { Link } from "@tanstack/react-router";
import { BotIcon, KeyboardIcon, PaletteIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { BackToProjectsLink, WindowControlsSpace } from "../sidebar/sidebar.tsx";

type SettingsSectionLink = { label: string; to: string; icon: LucideIcon };

const SETTINGS_SECTION_LINKS: SettingsSectionLink[] = [
  { label: "Appearance", to: "/settings/appearance", icon: PaletteIcon },
  { label: "Keyboard shortcuts", to: "/settings/shortcuts", icon: KeyboardIcon },
  { label: "Agent access", to: "/settings/agents", icon: BotIcon },
];

/** Settings: the sections in a sidebar on the left, the open one on the right. Phones stack them. */
export function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background lg:flex-row">
      <SettingsSidebar />
      <main className="scrollbar-subtle min-h-0 flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}

function SettingsSidebar() {
  return (
    <aside className="flex shrink-0 flex-col border-b bg-sidebar lg:w-64 lg:border-r lg:border-b-0">
      <WindowControlsSpace />
      <div className="flex flex-col gap-4 p-4">
        <BackToProjectsLink />
        <span className="text-base font-medium text-foreground">Settings</span>
        <nav className="flex flex-wrap gap-1 lg:flex-col">
          {SETTINGS_SECTION_LINKS.map((sectionLink) => (
            <SettingsSidebarLink key={sectionLink.to} sectionLink={sectionLink} />
          ))}
        </nav>
      </div>
    </aside>
  );
}

function SettingsSidebarLink({ sectionLink }: { sectionLink: SettingsSectionLink }) {
  const SectionIcon = sectionLink.icon;
  return (
    <Link
      to={sectionLink.to}
      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-neutral-700 hover:bg-sidebar-accent dark:text-neutral-300"
      activeProps={{ className: "bg-sidebar-accent font-medium text-foreground" }}
    >
      <SectionIcon className="size-4 text-muted-foreground" />
      {sectionLink.label}
    </Link>
  );
}

type SettingsPageProps = {
  title: string;
  description: string;
  children: ReactNode;
};

/** One settings section's page: a title, a line about it, then its settings. */
export function SettingsPage({ title, description, children }: SettingsPageProps) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-medium text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      {children}
    </div>
  );
}

type SettingsGroupProps = {
  title: string;
  description?: string;
  children: ReactNode;
};

/** A group of related settings under a small heading. */
export function SettingsGroup({ title, description, children }: SettingsGroupProps) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        <SettingsGroupDescription description={description} />
      </div>
      {children}
    </section>
  );
}

function SettingsGroupDescription({ description }: { description: string | undefined }) {
  if (!description) {
    return null;
  }
  return <p className="text-sm text-muted-foreground">{description}</p>;
}
