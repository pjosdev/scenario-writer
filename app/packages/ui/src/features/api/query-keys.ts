// Every TanStack Query key in one place, so invalidating "the entities of this project" can't drift
// from the key the sidebar reads them with.

export const queryKeys = {
  currentUser: ["current-user"] as const,
  shortcutLetters: ["shortcut-letters"] as const,
  apiTokens: ["api-tokens"] as const,
  projects: ["projects"] as const,
  projectEntities: (projectId: string) => ["projects", projectId, "entities"] as const,
  entity: (entityId: string) => ["entities", entityId] as const,
  entityMedia: (entityId: string) => ["entities", entityId, "media"] as const,
};
