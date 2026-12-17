import { sanitizeTypePatch, typeKeyFor, type EntityTypeDefinition } from "@workspace/shared/model";
import { and, eq, sql } from "drizzle-orm";

import { roleInProject } from "../access";
import { getDb } from "../db";
import type { ApiApp } from "../hono-types";
import { currentUserId, notFound, readJsonBodyOrEmpty } from "../http-helpers";
import { isLabelTaken, projectTypes, toTypeDefinition } from "../project-types";
import { entities, entityTypes } from "../schema";

// A project's entity types. Any member can manage them, like entities.

const MAX_TYPES_PER_PROJECT = 40;

export function registerTypeRoutes(app: ApiApp) {
  app.get("/api/projects/:id/types", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }
    return context.json(await projectTypes(db, projectId));
  });

  app.post("/api/projects/:id/types", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }

    const types = await projectTypes(db, projectId);
    if (types.length >= MAX_TYPES_PER_PROJECT) {
      return context.json({ error: "That's a lot of types. Remove one first." }, 400);
    }

    const existingKeys = new Set(types.map((typeDefinition) => typeDefinition.key));
    const patch = sanitizeTypePatch(await readJsonBodyOrEmpty(context), existingKeys);
    if (!patch.label) {
      return context.json({ error: "Give the type a name." }, 400);
    }
    if (isLabelTaken(types, patch.label)) {
      return context.json({ error: `There's already a type called "${patch.label}".` }, 400);
    }

    const highestSort = Math.max(-1, ...types.map((typeDefinition) => typeDefinition.sort));
    const newType: EntityTypeDefinition = {
      key: typeKeyFor(patch.label, existingKeys),
      label: patch.label,
      plural: patch.plural ?? `${patch.label}s`,
      icon: patch.icon ?? "tag",
      color: patch.color ?? "slate",
      fields: patch.fields ?? [],
      sort: highestSort + 1,
    };
    await db.insert(entityTypes).values({ ...newType, projectId, createdAt: new Date() });
    return context.json(newType, 201);
  });

  app.patch("/api/projects/:id/types/:key", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const typeKey = context.req.param("key");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }

    const types = await projectTypes(db, projectId);
    const typeExists = types.some((typeDefinition) => typeDefinition.key === typeKey);
    if (!typeExists) {
      return notFound(context);
    }

    const existingKeys = new Set(types.map((typeDefinition) => typeDefinition.key));
    const patch = sanitizeTypePatch(await readJsonBodyOrEmpty(context), existingKeys);
    if (patch.label && isLabelTaken(types, patch.label, typeKey)) {
      return context.json({ error: `There's already a type called "${patch.label}".` }, 400);
    }
    if (patch.plural && isLabelTaken(types, patch.plural, typeKey)) {
      return context.json({ error: `There's already a type called "${patch.plural}".` }, 400);
    }

    const updatedRow = await db
      .update(entityTypes)
      .set(patch)
      .where(and(eq(entityTypes.projectId, projectId), eq(entityTypes.key, typeKey)))
      .returning()
      .get();
    if (!updatedRow) {
      return notFound(context);
    }
    return context.json(toTypeDefinition(updatedRow));
  });

  // Body: { keys: [...] } in the new order.
  app.put("/api/projects/:id/types/order", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }

    const requestBody = (await readJsonBodyOrEmpty(context)) as { keys?: unknown };
    if (!Array.isArray(requestBody.keys)) {
      return context.json({ error: "keys required" }, 400);
    }

    const orderedKeys = requestBody.keys.filter((key): key is string => typeof key === "string");
    const sortUpdates = orderedKeys.map((typeKey, position) =>
      db
        .update(entityTypes)
        .set({ sort: position })
        .where(and(eq(entityTypes.projectId, projectId), eq(entityTypes.key, typeKey))),
    );
    // db.batch needs at least one statement.
    const [firstUpdate, ...otherUpdates] = sortUpdates;
    if (firstUpdate !== undefined) {
      await db.batch([firstUpdate, ...otherUpdates]);
    }
    return context.json(await projectTypes(db, projectId));
  });

  // Only empty types can go: deleting entities is a decision people make one at a time.
  app.delete("/api/projects/:id/types/:key", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const typeKey = context.req.param("key");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }

    const usage = await db
      .select({ count: sql<number>`count(*)` })
      .from(entities)
      .where(and(eq(entities.projectId, projectId), eq(entities.type, typeKey)))
      .get();
    const entityCount = usage?.count ?? 0;
    if (entityCount) {
      let usageDescription = "entries use";
      if (entityCount === 1) {
        usageDescription = "entry uses";
      }
      return context.json(
        {
          error: `${entityCount} ${usageDescription} this type. Delete them first.`,
          count: entityCount,
        },
        409,
      );
    }

    await db
      .delete(entityTypes)
      .where(and(eq(entityTypes.projectId, projectId), eq(entityTypes.key, typeKey)));
    return context.json({ ok: true });
  });
}
