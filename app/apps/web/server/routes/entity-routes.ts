import {
  sanitizeFields,
  STORY,
  startingFieldsFor,
  type Field,
  type EntityTypeDefinition,
} from "@workspace/shared/model";
import { and, desc, eq, like, type SQL } from "drizzle-orm";

import { findEntityMembership, roleInProject } from "../access";
import type { Db } from "../db";
import { getDb } from "../db";
import type { ApiApp } from "../hono-types";
import { currentUserId, isImage, notFound, readJsonBodyOrEmpty } from "../http-helpers";
import { getEntityWithLinks, retarget, syncLinks } from "../links";
import { emptyDocument, touchProject } from "../project-helpers";
import { projectTypes } from "../project-types";
import { entities, links, media, type Entity } from "../schema";

// Entities: stories and everything in them. Saving one rebuilds its links.

type EntityInput = {
  id?: string;
  projectId?: unknown;
  type?: unknown;
  name?: string;
  fields?: unknown;
  body?: unknown;
  status?: "draft" | "active";
  coverId?: string | null;
};

const SEARCH_RESULT_LIMIT = 20;
const LIST_LIMIT = 2000;
const MAX_REPLACEMENT_NAME_LENGTH = 200;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

/** The client may mint the id (optimistic chip insert); otherwise we do. */
function idForNewEntity(clientId: unknown) {
  if (typeof clientId === "string" && UUID_PATTERN.test(clientId)) {
    return clientId;
  }
  return crypto.randomUUID();
}

/** The given name, or "Untitled character" (etc.) when there isn't one. */
function nameForNewEntity(
  rawName: string | undefined,
  typeDefinition: EntityTypeDefinition | undefined,
) {
  const trimmedName = rawName?.trim();
  if (trimmedName) {
    return trimmedName;
  }
  const typeLabel = typeDefinition?.label ?? "story";
  return `Untitled ${typeLabel.toLowerCase()}`;
}

/** The type's starting fields, unless the request sent fields of its own. */
function fieldsForNewEntity(
  rawFields: unknown,
  typeDefinition: EntityTypeDefinition | undefined,
  types: EntityTypeDefinition[],
) {
  if (rawFields === undefined) {
    return startingFieldsFor(typeDefinition);
  }
  const typeKeys = new Set(types.map((candidate) => candidate.key));
  return sanitizeFields(rawFields, typeKeys);
}

/** The replacement's name from the request, or the old entity's name. */
function nameForReplacement(rawName: unknown, oldName: string) {
  if (typeof rawName !== "string") {
    return oldName;
  }
  const trimmedName = rawName.trim().slice(0, MAX_REPLACEMENT_NAME_LENGTH);
  if (trimmedName === "") {
    return oldName;
  }
  return trimmedName;
}

/** Delete an entity and its media files. Its links and media rows cascade in the database. */
async function deleteEntityAndMedia(mediaBucket: R2Bucket, db: Db, entityId: string) {
  const files = await db
    .select({ storedAs: media.storedAs })
    .from(media)
    .where(eq(media.entityId, entityId))
    .all();
  await db.delete(entities).where(eq(entities.id, entityId));
  if (files.length > 0) {
    await mediaBucket.delete(files.map((file) => file.storedAs));
  }
}

type ReplacementEntityInput = {
  oldEntity: Entity;
  projectId: string;
  newType: string;
  newTypeDefinition: EntityTypeDefinition | undefined;
  newName: string;
  now: Date;
};

/**
 * The entity that replaces `oldEntity`, as a new draft. It keeps the old entity's field names (with
 * empty values), then gets any of its type's starting fields it doesn't already have.
 */
async function createReplacementEntity(db: Db, input: ReplacementEntityInput) {
  const keptFields: Field[] = input.oldEntity.fields
    .filter((field) => field.key)
    .map((field) => ({ ...field, value: "" }));
  const startingFieldsNotKept = startingFieldsFor(input.newTypeDefinition).filter(
    (startingField) => {
      const isAlreadyKept = keptFields.some((keptField) => keptField.key === startingField.key);
      return !isAlreadyKept;
    },
  );

  const newEntityId = crypto.randomUUID();
  await db.insert(entities).values({
    id: newEntityId,
    projectId: input.projectId,
    type: input.newType,
    name: input.newName,
    fields: [...keptFields, ...startingFieldsNotKept],
    body: emptyDocument(),
    status: "draft",
    createdAt: input.now,
    updatedAt: input.now,
  });
  return newEntityId;
}

/**
 * Point every chip, field reference and link field that targets `oldEntityId` at `newTarget`.
 * Returns the ids of the entities that linked to the old one.
 */
async function retargetLinksTo(
  db: Db,
  oldEntityId: string,
  newTarget: { id: string; name: string; type: string },
  now: Date,
) {
  const sourceRows = await db
    .selectDistinct({ id: links.sourceId })
    .from(links)
    .where(eq(links.targetId, oldEntityId))
    .all();
  const sourceIds = sourceRows
    .map((sourceRow) => sourceRow.id)
    .filter((sourceId) => sourceId !== oldEntityId);

  for (const sourceId of sourceIds) {
    const source = await db
      .select({ body: entities.body, fields: entities.fields })
      .from(entities)
      .where(eq(entities.id, sourceId))
      .get();
    if (!source) {
      continue;
    }
    const retargeted = retarget(source.body, source.fields, oldEntityId, newTarget);
    if (retargeted) {
      await db
        .update(entities)
        .set({ ...retargeted, updatedAt: now })
        .where(eq(entities.id, sourceId));
    }
  }
  return sourceIds;
}

export function registerEntityRoutes(app: ApiApp) {
  // Always scoped to one project: ?project=<id> (plus optional q / type).
  app.get("/api/entities", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.query("project");
    if (!projectId) {
      return context.json({ error: "project required" }, 400);
    }
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }

    const searchText = context.req.query("q")?.trim();
    const typeFilter = context.req.query("type");
    const filters: SQL[] = [eq(entities.projectId, projectId)];
    if (searchText) {
      filters.push(like(entities.name, `%${searchText}%`));
    }
    if (typeFilter) {
      filters.push(eq(entities.type, typeFilter));
    }

    let rowLimit = LIST_LIMIT;
    if (searchText) {
      rowLimit = SEARCH_RESULT_LIMIT;
    }

    const entitySummaries = await db
      .select({
        id: entities.id,
        projectId: entities.projectId,
        type: entities.type,
        name: entities.name,
        fields: entities.fields,
        status: entities.status,
        coverId: entities.coverId,
        createdAt: entities.createdAt,
        updatedAt: entities.updatedAt,
      })
      .from(entities)
      .where(and(...filters))
      .orderBy(desc(entities.updatedAt))
      .limit(rowLimit)
      .all();
    return context.json(entitySummaries);
  });

  app.post("/api/entities", async (context) => {
    const db = getDb(context.env);
    const input = (await context.req.json()) as EntityInput;

    let projectId = "";
    if (typeof input.projectId === "string") {
      projectId = input.projectId;
    }
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return context.json({ error: "unknown project" }, 400);
    }

    const types = await projectTypes(db, projectId);
    const typeDefinition = types.find((candidate) => candidate.key === input.type);
    if (input.type !== STORY && !typeDefinition) {
      return context.json({ error: "invalid type" }, 400);
    }

    const entityType = input.type as string;
    const now = new Date();
    const entityId = idForNewEntity(input.id);
    await db.insert(entities).values({
      id: entityId,
      projectId,
      type: entityType,
      name: nameForNewEntity(input.name, typeDefinition),
      fields: fieldsForNewEntity(input.fields, typeDefinition, types),
      body: input.body ?? emptyDocument(),
      status: input.status ?? "draft",
      createdAt: now,
      updatedAt: now,
    });
    await Promise.all([syncLinks(db, entityId), touchProject(db, projectId)]);
    return context.json(await getEntityWithLinks(db, entityId), 201);
  });

  app.get("/api/entities/:id", async (context) => {
    const db = getDb(context.env);
    const entityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), entityId);
    if (!membership) {
      return notFound(context);
    }
    const entity = await getEntityWithLinks(db, entityId);
    if (!entity) {
      return notFound(context);
    }
    return context.json(entity);
  });

  app.patch("/api/entities/:id", async (context) => {
    const db = getDb(context.env);
    const entityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), entityId);
    if (!membership) {
      return notFound(context);
    }

    const input = (await context.req.json()) as EntityInput;
    const patch: Partial<typeof entities.$inferInsert> = { updatedAt: new Date() };

    if (typeof input.name === "string") {
      let newName = input.name.trim();
      if (newName === "") {
        newName = "Untitled";
      }
      patch.name = newName;
    }
    if (input.fields !== undefined && membership.projectId) {
      const types = await projectTypes(db, membership.projectId);
      const typeKeys = new Set(types.map((typeDefinition) => typeDefinition.key));
      patch.fields = sanitizeFields(input.fields, typeKeys);
    }
    if (input.body !== undefined) {
      patch.body = input.body;
    }
    if (input.status) {
      patch.status = input.status;
    }

    if (input.coverId === null) {
      patch.coverId = null;
    } else if (typeof input.coverId === "string") {
      const coverMedia = await db.select().from(media).where(eq(media.id, input.coverId)).get();
      if (!coverMedia || coverMedia.entityId !== entityId || !isImage(coverMedia.mime)) {
        return context.json({ error: "cover must be one of this entity's images" }, 400);
      }
      patch.coverId = coverMedia.id;
    }

    await db.update(entities).set(patch).where(eq(entities.id, entityId));

    const linksMayHaveChanged = input.body !== undefined || input.fields !== undefined;
    const followUpWork: Promise<unknown>[] = [];
    if (linksMayHaveChanged) {
      followUpWork.push(syncLinks(db, entityId));
    }
    followUpWork.push(touchProject(db, membership.projectId));
    await Promise.all(followUpWork);

    return context.json(await getEntityWithLinks(db, entityId));
  });

  // Chips and field references to a deleted entity stay in the text (the app shows them as broken)
  // so nobody's writing silently changes. To avoid that, use /replace instead.
  app.delete("/api/entities/:id", async (context) => {
    const db = getDb(context.env);
    const entityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), entityId);
    if (!membership) {
      return notFound(context);
    }
    await deleteEntityAndMedia(context.env.MEDIA, db, entityId);
    await touchProject(db, membership.projectId);
    return context.json({ ok: true });
  });

  // Delete an entity, but first create a new one and move everything that linked to the old one onto it.
  // Body: { name, type }. The replacement starts with the old entity's field names (empty), so
  // `@old.age`-style references become empty placeholders rather than missing ones.
  app.post("/api/entities/:id/replace", async (context) => {
    const db = getDb(context.env);
    const oldEntityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), oldEntityId);
    if (!membership?.projectId) {
      return notFound(context);
    }
    const oldEntity = await db.select().from(entities).where(eq(entities.id, oldEntityId)).get();
    if (!oldEntity) {
      return notFound(context);
    }

    const requestBody = (await readJsonBodyOrEmpty(context)) as { name?: unknown; type?: unknown };
    const types = await projectTypes(db, membership.projectId);
    let newType = oldEntity.type;
    if (typeof requestBody.type === "string") {
      newType = requestBody.type;
    }
    const typeDefinition = types.find((candidate) => candidate.key === newType);
    if (newType !== STORY && !typeDefinition) {
      return context.json({ error: "invalid type" }, 400);
    }
    const newName = nameForReplacement(requestBody.name, oldEntity.name);

    const now = new Date();
    const newEntityId = await createReplacementEntity(db, {
      oldEntity,
      projectId: membership.projectId,
      newType,
      newTypeDefinition: typeDefinition,
      newName,
      now,
    });
    const newTarget = { id: newEntityId, name: newName, type: newType };
    const sourceIds = await retargetLinksTo(db, oldEntityId, newTarget, now);

    await deleteEntityAndMedia(context.env.MEDIA, db, oldEntityId);
    const relinkWork = sourceIds.map((sourceId) => syncLinks(db, sourceId));
    await Promise.all([...relinkWork, touchProject(db, membership.projectId)]);

    const replacement = { entity: await getEntityWithLinks(db, newEntityId), updated: sourceIds };
    return context.json(replacement, 201);
  });
}
