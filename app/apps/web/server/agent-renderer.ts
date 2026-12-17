// Loads everything an agent can see (its owner's projects) into a Renderer, which turns it into
// markdown for the agent API and MCP.
import { asc, desc, inArray } from "drizzle-orm";

import { memberProjectIds } from "./access";
import { getDb, type Env } from "./db";
import type { ApiContext } from "./hono-types";
import { currentUserId, D1_MAX_PARAMS, requestOrigin, splitIntoChunks } from "./http-helpers";
import { Renderer } from "./render";
import { entities, entityTypes, links, media, projects, type Media } from "./schema";

type LinkSnapshotRow = { sourceId: string; targetId: string; relation: string | null };

export async function loadRenderer(env: Env, origin: string, userId: string) {
  const db = getDb(env);
  const mediaBaseUrl = `${origin}/api/media`;

  const projectIds = await memberProjectIds(db, userId);
  if (projectIds.length === 0) {
    const emptySnapshot = { projects: [], types: [], entities: [], links: [], media: [] };
    return new Renderer(emptySnapshot, mediaBaseUrl);
  }

  const projectRows = await db
    .select()
    .from(projects)
    .where(inArray(projects.id, projectIds))
    .orderBy(desc(projects.updatedAt))
    .all();
  const entityRows = await db
    .select()
    .from(entities)
    .where(inArray(entities.projectId, projectIds))
    .all();
  const typeRows = await db
    .select()
    .from(entityTypes)
    .where(inArray(entityTypes.projectId, projectIds))
    .orderBy(asc(entityTypes.sort), asc(entityTypes.createdAt))
    .all();

  const entityIds = entityRows.map((entity) => entity.id);
  const linkRows: LinkSnapshotRow[] = [];
  const mediaRows: Media[] = [];
  for (const entityIdChunk of splitIntoChunks(entityIds, D1_MAX_PARAMS)) {
    const chunkLinks = await db
      .select({ sourceId: links.sourceId, targetId: links.targetId, relation: links.relation })
      .from(links)
      .where(inArray(links.sourceId, entityIdChunk))
      .all();
    linkRows.push(...chunkLinks);

    const chunkMedia = await db
      .select()
      .from(media)
      .where(inArray(media.entityId, entityIdChunk))
      .orderBy(asc(media.createdAt))
      .all();
    mediaRows.push(...chunkMedia);
  }

  const snapshot = {
    projects: projectRows,
    types: typeRows,
    entities: entityRows,
    links: linkRows,
    media: mediaRows,
  };
  return new Renderer(snapshot, mediaBaseUrl);
}

/** A Renderer for the user making this request. */
export function rendererForRequest(context: ApiContext) {
  return loadRenderer(context.env, requestOrigin(context), currentUserId(context));
}
