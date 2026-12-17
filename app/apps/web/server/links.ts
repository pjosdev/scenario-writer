import { linkIds, withLinkIds, type Field } from "@workspace/shared/model";
import { and, eq, inArray, type SQL } from "drizzle-orm";

import type { Db } from "./db";
import { D1_MAX_PARAMS, splitIntoChunks } from "./http-helpers";
import { entities, links } from "./schema";

/** A link row binds three values: sourceId, targetId and relation. */
const COLUMNS_PER_LINK_ROW = 3;

// The link graph. Links are never edited directly: they're derived from an entity's body (chips and
// field references) and its entity-kind fields every time it's saved.

/** A node of a TipTap JSON document. */
type JSONNode = { type?: string; attrs?: Record<string, unknown>; content?: JSONNode[] };

type LinkRow = { targetId: string; relation: string | null };

/** Chips (entityMention) and live field values (fieldRef) both point at another entity. */
function isReferenceNode(node: JSONNode) {
  return node.type === "entityMention" || node.type === "fieldRef";
}

/** A chip's relation label ("mom"), or null if it has none. */
function relationFrom(rawRelation: unknown): string | null {
  if (typeof rawRelation !== "string") {
    return null;
  }
  const trimmedRelation = rawRelation.trim();
  if (trimmedRelation === "") {
    return null;
  }
  return trimmedRelation;
}

/** Every chip and field reference in a TipTap document, as link rows, in document order. */
function collectBodyLinks(node: unknown): LinkRow[] {
  const documentNode = node as JSONNode | null;
  if (!documentNode || typeof documentNode !== "object") {
    return [];
  }

  const foundLinks: LinkRow[] = [];
  const targetId = documentNode.attrs?.id;
  if (isReferenceNode(documentNode) && typeof targetId === "string") {
    foundLinks.push({ targetId, relation: relationFrom(documentNode.attrs?.relation) });
  }

  const childNodes = documentNode.content ?? [];
  for (const childNode of childNodes) {
    foundLinks.push(...collectBodyLinks(childNode));
  }
  return foundLinks;
}

/** Rebuild an entity's outgoing links from its body (chips, field refs) and its entity-kind fields. */
export async function syncLinks(db: Db, sourceId: string) {
  const source = await db
    .select({ body: entities.body, fields: entities.fields, projectId: entities.projectId })
    .from(entities)
    .where(eq(entities.id, sourceId))
    .get();
  if (!source) {
    return;
  }

  const linksFromFields = source.fields.flatMap((field) =>
    linkIds(field).map((targetId) => ({ targetId, relation: field.key })),
  );
  const candidateLinks: LinkRow[] = [...collectBodyLinks(source.body), ...linksFromFields];

  const uniqueTargetIds = [...new Set(candidateLinks.map((candidate) => candidate.targetId))];
  const targetIds = uniqueTargetIds.filter((targetId) => targetId !== sourceId);

  // Same project only: links never cross between projects.
  let sameProjectFilter: SQL | undefined = undefined;
  if (source.projectId) {
    sameProjectFilter = eq(entities.projectId, source.projectId);
  }

  const existingTargetIds = new Set<string>();
  for (const targetIdChunk of splitIntoChunks(targetIds, D1_MAX_PARAMS)) {
    const existingTargets = await db
      .select({ id: entities.id })
      .from(entities)
      .where(and(inArray(entities.id, targetIdChunk), sameProjectFilter))
      .all();
    for (const existingTarget of existingTargets) {
      existingTargetIds.add(existingTarget.id);
    }
  }

  const seenLinkKeys = new Set<string>();
  const linksToInsert = candidateLinks.filter((candidate) => {
    const linkKey = `${candidate.targetId}|${candidate.relation ?? ""}`;
    const targetExists = existingTargetIds.has(candidate.targetId);
    const isDuplicate = seenLinkKeys.has(linkKey);
    if (!targetExists || isDuplicate) {
      return false;
    }
    seenLinkKeys.add(linkKey);
    return true;
  });

  // D1 has no interactive transactions; a batch runs atomically.
  const rowsPerInsert = Math.floor(D1_MAX_PARAMS / COLUMNS_PER_LINK_ROW);
  const insertStatements = splitIntoChunks(linksToInsert, rowsPerInsert).map((linkChunk) =>
    db.insert(links).values(linkChunk.map((link) => ({ sourceId, ...link }))),
  );
  await db.batch([db.delete(links).where(eq(links.sourceId, sourceId)), ...insertStatements]);
}

/** An entity with the entities it links to (outgoing) and the ones that link to it (incoming). */
export async function getEntityWithLinks(db: Db, entityId: string) {
  const entity = await db.select().from(entities).where(eq(entities.id, entityId)).get();
  if (!entity) {
    return null;
  }

  const linkedEntityColumns = {
    id: entities.id,
    name: entities.name,
    type: entities.type,
    relation: links.relation,
  };
  const [outgoing, incoming] = await Promise.all([
    db
      .select(linkedEntityColumns)
      .from(links)
      .innerJoin(entities, eq(links.targetId, entities.id))
      .where(eq(links.sourceId, entityId))
      .all(),
    db
      .select(linkedEntityColumns)
      .from(links)
      .innerJoin(entities, eq(links.sourceId, entities.id))
      .where(eq(links.targetId, entityId))
      .all(),
  ]);
  return { ...entity, outgoing, incoming };
}

type NewLinkTarget = { id: string; name: string; type: string };

/**
 * Point every chip, field reference and link field at `newTarget` instead of `oldTargetId`.
 * Returns null if nothing changed.
 */
export function retarget(
  body: unknown,
  fields: Field[],
  oldTargetId: string,
  newTarget: NewLinkTarget,
) {
  let hasChanged = false;

  function retargetNode(node: unknown): unknown {
    const documentNode = node as JSONNode | null;
    if (!documentNode || typeof documentNode !== "object") {
      return node;
    }

    let updatedNode = documentNode;
    const pointsAtOldTarget = documentNode.attrs?.id === oldTargetId;
    if (isReferenceNode(documentNode) && pointsAtOldTarget) {
      hasChanged = true;
      let label = newTarget.name;
      if (documentNode.type === "fieldRef") {
        label = `${newTarget.name}.${String(documentNode.attrs?.key)}`;
      }
      updatedNode = {
        ...documentNode,
        attrs: { ...documentNode.attrs, id: newTarget.id, type: newTarget.type, label },
      };
    }

    if (documentNode.content) {
      return { ...updatedNode, content: documentNode.content.map(retargetNode) };
    }
    return updatedNode;
  }

  const newBody = retargetNode(body);

  const newFields = fields.map((field) => {
    const linkedIds = linkIds(field);
    if (!linkedIds.includes(oldTargetId)) {
      return field;
    }
    hasChanged = true;
    const retargetedIds = linkedIds.map((linkedId) => {
      if (linkedId === oldTargetId) {
        return newTarget.id;
      }
      return linkedId;
    });
    return withLinkIds(field, retargetedIds);
  });

  if (!hasChanged) {
    return null;
  }
  return { body: newBody, fields: newFields };
}
