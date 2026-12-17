import type { LinkedEntity } from "@workspace/shared/api-types";
import { PanelLeftOpenIcon } from "lucide-react";

import { EntityChip } from "../entities/entity-chip.tsx";
import { ShortcutsPanel } from "../shortcuts/shortcuts-panel.tsx";

type InspectorProps = {
  outgoingLinks: LinkedEntity[];
  incomingLinks: LinkedEntity[];
  onCollapse: () => void;
};

/** The right pane: what the open entity links to, what links to it, and the shortcuts. */
export function Inspector({ outgoingLinks, incomingLinks, onCollapse }: InspectorProps) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-l bg-background lg:flex">
      <div className="scrollbar-subtle min-h-0 flex-1 overflow-y-auto pt-5 pr-2.5 pb-6 pl-4">
        <CollapseButton onCollapse={onCollapse} />
        <div className="flex flex-col gap-20 pt-6">
          <LinkList title="Links to" links={outgoingLinks} />
          <LinkList title="Linked from" links={incomingLinks} />
        </div>
      </div>
      <ShortcutsPanel />
    </aside>
  );
}

/** Phones: the links go under the text, in the same scrolling column. */
export function PhoneLinks({
  outgoingLinks,
  incomingLinks,
}: {
  outgoingLinks: LinkedEntity[];
  incomingLinks: LinkedEntity[];
}) {
  return (
    <div className="flex flex-col gap-8 border-t pt-6 lg:hidden">
      <LinkList title="Links to" links={outgoingLinks} />
      <LinkList title="Linked from" links={incomingLinks} />
    </div>
  );
}

function CollapseButton({ onCollapse }: { onCollapse: () => void }) {
  return (
    <button
      type="button"
      className="flex size-7 items-center justify-center rounded-lg border bg-background text-foreground hover:bg-muted"
      aria-label="Hide links panel"
      title="Hide links panel"
      onClick={onCollapse}
    >
      <PanelLeftOpenIcon className="size-3.5" />
    </button>
  );
}

function LinkList({ title, links }: { title: string; links: LinkedEntity[] }) {
  return (
    <section className="flex flex-col gap-4">
      <LinkListHeader title={title} linkCount={links.length} />
      <LinkListItems links={links} />
    </section>
  );
}

function LinkListHeader({ title, linkCount }: { title: string; linkCount: number }) {
  return (
    <h2 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      {title}
      <span className="rounded-md bg-muted px-1.5 py-0.5 text-neutral-600 dark:text-neutral-300">
        {linkCount}
      </span>
    </h2>
  );
}

function LinkListItems({ links }: { links: LinkedEntity[] }) {
  if (links.length === 0) {
    return <p className="pt-2 text-sm font-medium text-muted-foreground">Nothing linked yet</p>;
  }
  return (
    <ul className="flex flex-col items-start gap-1.5">
      {links.map((link, index) => (
        <li key={`${link.id}-${link.relation ?? ""}-${index}`}>
          <EntityChip
            entityId={link.id}
            fallbackName={link.name}
            fallbackType={link.type}
            relation={link.relation}
          />
        </li>
      ))}
    </ul>
  );
}
