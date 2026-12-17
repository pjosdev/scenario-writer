// What the HTTP API returns, as the clients see it (JSON: dates are ISO strings).
// Keep these additive: an older desktop build may be reading a newer server's responses.
import type { EntityTypeDefinition, EntityTypeKey, Field } from "./model";

export type User = { id: string; email: string; name: string | null };

/** A token an agent (Claude Code, say) uses to reach the MCP server. The token itself isn't kept. */
export type ApiToken = {
  id: string;
  name: string;
  canWrite: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

/** A new token. This is the only time the token itself is ever returned. */
export type CreatedApiToken = { id: string; token: string; mcpUrl: string };

export type ProjectRole = "owner" | "editor";

export type Project = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  role: ProjectRole;
  memberCount: number;
  /** How many entities the project has of each type (only types that have any). */
  counts: Record<EntityTypeKey, number>;
  /** The project's own entity types, in sidebar order. Stories aren't included. */
  types: EntityTypeDefinition[];
};

export type EntityStatus = "draft" | "active";

/** An entity without its body or links: what lists and the sidebar need. */
export type EntitySummary = {
  id: string;
  projectId: string | null;
  type: EntityTypeKey;
  name: string;
  fields: Field[];
  status: EntityStatus;
  coverId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One end of a link: the entity on the other side, and the relation (a link field's key) if any. */
export type LinkedEntity = {
  id: string;
  name: string;
  type: EntityTypeKey;
  relation: string | null;
};

/** A whole entity: its summary, its TipTap document, and its links in both directions. */
export type Entity = EntitySummary & {
  body: unknown;
  outgoing: LinkedEntity[];
  incoming: LinkedEntity[];
};

export type Media = {
  id: string;
  entityId: string;
  filename: string;
  mime: string;
  size: number;
  createdAt: string;
};

export type UploadMediaResult = { media: Media[]; coverId: string | null };

export type DeleteMediaResult = { ok: true; coverId: string | null };

/** POST /api/entities/:id/replace: the new entity, and the ids of entities whose links moved to it. */
export type ReplaceEntityResult = { entity: Entity; updated: string[] };

/** The body of every error response. */
export type ApiErrorBody = { error?: string };
