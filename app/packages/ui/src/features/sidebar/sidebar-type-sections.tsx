import { useParams } from "@tanstack/react-router";
import type { EntitySummary } from "@workspace/shared/api-types";
import type { EntityTypeDefinition } from "@workspace/shared/model";
import { cn } from "@workspace/ui/lib/utils";
import { PlusIcon } from "lucide-react";

import {
  useCreateUntitledEntity,
  useOpenEntity,
  useProjectEntities,
} from "../entities/use-project-entities.ts";
import { useTypeDefinitions } from "../projects/use-projects.ts";
import { fallbackTypeDefinition } from "../types/type-definitions.ts";
import { typeColorClasses } from "../types/type-styles.ts";
import { useSidebarDrawer, useWorkspaceProjectId } from "../workspace/workspace-context.tsx";

type TypeSection = {
  typeDefinition: EntityTypeDefinition;
  entities: EntitySummary[];
};

/** A section per type (Stories first), each listing that type's entities by name. */
export function SidebarTypeSections({ filterText }: { filterText: string }) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const typeDefinitions = useTypeDefinitions(projectId);
  const entities = entitiesQuery.data ?? [];

  const allSections = buildTypeSections(entities, typeDefinitions, filterText);
  const isFiltering = filterText.trim() !== "";

  // While filtering, only the types with matches show (heading and entries).
  let shownSections = allSections;
  if (isFiltering) {
    shownSections = allSections.filter((section) => section.entities.length > 0);
  }

  if (shownSections.length === 0) {
    return <p className="pr-2.5 pl-4 text-sm text-muted-foreground">No results</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      {shownSections.map((section) => (
        <TypeSectionView key={section.typeDefinition.key} section={section} />
      ))}
    </div>
  );
}

/**
 * Group the entities that match the filter by type. Entities whose type was deleted (in another
 * window, say) get a section of their own at the end, so they don't disappear.
 */
function buildTypeSections(
  entities: EntitySummary[],
  typeDefinitions: EntityTypeDefinition[],
  filterText: string,
): TypeSection[] {
  const lowercaseFilter = filterText.trim().toLowerCase();
  const matchingEntities = entities.filter((entity) => {
    if (lowercaseFilter === "") {
      return true;
    }
    return entity.name.toLowerCase().includes(lowercaseFilter);
  });

  const knownTypeKeys = new Set(typeDefinitions.map((typeDefinition) => typeDefinition.key));
  const unknownTypeKeys = new Set<string>();
  for (const entity of matchingEntities) {
    if (!knownTypeKeys.has(entity.type)) {
      unknownTypeKeys.add(entity.type);
    }
  }
  const unknownTypeDefinitions = [...unknownTypeKeys].map(fallbackTypeDefinition);

  const allTypeDefinitions = [...typeDefinitions, ...unknownTypeDefinitions];
  return allTypeDefinitions.map((typeDefinition) => {
    const entitiesOfType = matchingEntities.filter((entity) => entity.type === typeDefinition.key);
    const entitiesByName = entitiesOfType.toSorted((first, second) =>
      first.name.localeCompare(second.name),
    );
    return { typeDefinition, entities: entitiesByName };
  });
}

function TypeSectionView({ section }: { section: TypeSection }) {
  return (
    <section className="flex flex-col gap-4">
      <TypeSectionHeader typeDefinition={section.typeDefinition} />
      <ul className="flex flex-col gap-1 pr-0.5 pl-2">
        {section.entities.map((entity) => (
          <EntityRow key={entity.id} entity={entity} />
        ))}
      </ul>
    </section>
  );
}

function TypeSectionHeader({ typeDefinition }: { typeDefinition: EntityTypeDefinition }) {
  const createUntitledEntity = useCreateUntitledEntity();
  const sidebarDrawer = useSidebarDrawer();
  const colorClasses = typeColorClasses(typeDefinition.color);
  const newEntityLabel = `New ${typeDefinition.label.toLowerCase()}`;

  return (
    <header className="flex items-center justify-between pr-2.5 pl-4">
      <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <span className={cn("size-2 rounded-full", colorClasses.dot)} />
        {typeDefinition.plural}
      </span>
      <button
        type="button"
        className="-mr-1 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        aria-label={newEntityLabel}
        title={newEntityLabel}
        onClick={() => {
          sidebarDrawer.close();
          void createUntitledEntity(typeDefinition);
        }}
      >
        <PlusIcon className="size-3.5" />
      </button>
    </header>
  );
}

function EntityRow({ entity }: { entity: EntitySummary }) {
  const openEntity = useOpenEntity();
  const sidebarDrawer = useSidebarDrawer();
  const routeParams = useParams({ strict: false });
  const isOpen = routeParams.entityId === entity.id;
  const isDraft = entity.status === "draft";
  const rowStateClass = isOpen ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/50";

  return (
    <li>
      <button
        type="button"
        className={cn(
          "flex h-8 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-sm text-foreground",
          rowStateClass,
        )}
        onClick={() => {
          // On a phone, opening something closes the sidebar drawer.
          sidebarDrawer.close();
          openEntity(entity.id);
        }}
      >
        <span className="truncate">{entity.name}</span>
        <DraftBadge isDraft={isDraft} />
      </button>
    </li>
  );
}

function DraftBadge({ isDraft }: { isDraft: boolean }) {
  if (!isDraft) {
    return null;
  }
  return (
    <span className="shrink-0 rounded-full bg-sidebar-accent px-1.5 py-0.5 text-xs leading-none font-medium text-muted-foreground">
      Draft
    </span>
  );
}
