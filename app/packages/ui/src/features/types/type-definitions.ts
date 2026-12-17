import type { EntityTypeDefinition, EntityTypeKey } from "@workspace/shared/model";

import { useTypeDefinitions } from "../projects/use-projects.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";

/**
 * A plain grey definition for a type key the project no longer has (deleted in another window, say),
 * so its entities still have a section and a chip colour.
 */
export function fallbackTypeDefinition(typeKey: EntityTypeKey): EntityTypeDefinition {
  const label = typeKey === "" ? "Entry" : typeKey;
  const plural = typeKey === "" ? "Entries" : typeKey;
  return { key: typeKey, label, plural, icon: "tag", color: "slate", fields: [], sort: 999 };
}

/** The open project's definition of a type, live (renames and recolours show everywhere). */
export function useTypeDefinition(typeKey: EntityTypeKey): EntityTypeDefinition {
  const projectId = useWorkspaceProjectId();
  const typeDefinitions = useTypeDefinitions(projectId);
  const typeDefinition = typeDefinitions.find((candidate) => candidate.key === typeKey);
  return typeDefinition ?? fallbackTypeDefinition(typeKey);
}
