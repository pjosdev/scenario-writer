import { DEFAULT_TYPES, STORY } from "@workspace/shared/model";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";

import { roleInProject } from "../access";
import { getDb } from "../db";
import type { ApiApp } from "../hono-types";
import { currentUserId, notFound, readJsonBodyOrEmpty, splitIntoChunks } from "../http-helpers";
import { emptyDocument } from "../project-helpers";
import { seedTypes, toTypeDefinition } from "../project-types";
import { entities, entityTypes, media, projectMembers, projects } from "../schema";

// Projects: separate story worlds. List, create, rename, delete.

const MAX_PROJECT_NAME_LENGTH = 120;
const R2_MAX_KEYS_PER_DELETE = 1000;

/** The name from a create request, or "Untitled project". */
function newProjectName(rawName: unknown) {
  if (typeof rawName !== "string") {
    return "Untitled project";
  }
  const trimmedName = rawName.trim().slice(0, MAX_PROJECT_NAME_LENGTH);
  if (trimmedName === "") {
    return "Untitled project";
  }
  return trimmedName;
}

export function registerProjectRoutes(app: ApiApp) {
  app.get("/api/projects", async (context) => {
    const db = getDb(context.env);
    const memberships = await db
      .select({ project: projects, role: projectMembers.role })
      .from(projectMembers)
      .innerJoin(projects, eq(projectMembers.projectId, projects.id))
      .where(eq(projectMembers.userId, currentUserId(context)))
      .orderBy(desc(projects.updatedAt))
      .all();

    const projectIds = memberships.map((membership) => membership.project.id);
    if (projectIds.length === 0) {
      return context.json([]);
    }

    const [entityCounts, memberCounts, typeRows] = await Promise.all([
      db
        .select({
          projectId: entities.projectId,
          type: entities.type,
          count: sql<number>`count(*)`,
        })
        .from(entities)
        .where(inArray(entities.projectId, projectIds))
        .groupBy(entities.projectId, entities.type)
        .all(),
      db
        .select({ projectId: projectMembers.projectId, count: sql<number>`count(*)` })
        .from(projectMembers)
        .where(inArray(projectMembers.projectId, projectIds))
        .groupBy(projectMembers.projectId)
        .all(),
      db
        .select()
        .from(entityTypes)
        .where(inArray(entityTypes.projectId, projectIds))
        .orderBy(asc(entityTypes.sort), asc(entityTypes.createdAt))
        .all(),
    ]);

    const projectSummaries = memberships.map(({ project, role }) => {
      const memberCountRow = memberCounts.find((row) => row.projectId === project.id);
      const countsByType = entityCounts
        .filter((row) => row.projectId === project.id)
        .map((row) => [row.type, row.count]);
      const projectTypeDefinitions = typeRows
        .filter((row) => row.projectId === project.id)
        .map(toTypeDefinition);
      return {
        ...project,
        role,
        memberCount: memberCountRow?.count ?? 1,
        counts: Object.fromEntries(countsByType),
        types: projectTypeDefinitions,
      };
    });
    return context.json(projectSummaries);
  });

  app.post("/api/projects", async (context) => {
    const db = getDb(context.env);
    const requestBody = (await readJsonBodyOrEmpty(context)) as { name?: unknown };
    const now = new Date();
    const project = {
      id: crypto.randomUUID(),
      name: newProjectName(requestBody.name),
      createdAt: now,
      updatedAt: now,
    };
    const firstStory = {
      id: crypto.randomUUID(),
      projectId: project.id,
      type: STORY,
      name: "Untitled story",
      body: emptyDocument(),
      status: "active" as const,
      createdAt: now,
      updatedAt: now,
    };

    // Every project starts with one empty story to write in.
    await db.batch([
      db.insert(projects).values(project),
      db.insert(projectMembers).values({
        projectId: project.id,
        userId: currentUserId(context),
        role: "owner",
        createdAt: now,
      }),
      seedTypes(db, project.id, now),
      db.insert(entities).values(firstStory),
    ]);

    const createdProject = {
      ...project,
      role: "owner",
      memberCount: 1,
      counts: { [STORY]: 1 },
      types: DEFAULT_TYPES,
    };
    return context.json(createdProject, 201);
  });

  app.patch("/api/projects/:id", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (role !== "owner") {
      return notFound(context);
    }

    const requestBody = (await readJsonBodyOrEmpty(context)) as { name?: unknown };
    const rawName = requestBody.name;
    if (typeof rawName !== "string" || !rawName.trim()) {
      return context.json({ error: "name required" }, 400);
    }

    const updatedProject = await db
      .update(projects)
      .set({ name: rawName.trim().slice(0, MAX_PROJECT_NAME_LENGTH), updatedAt: new Date() })
      .where(eq(projects.id, projectId))
      .returning()
      .get();
    if (!updatedProject) {
      return notFound(context);
    }
    return context.json(updatedProject);
  });

  app.delete("/api/projects/:id", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (role !== "owner") {
      return notFound(context);
    }

    const files = await db
      .select({ storedAs: media.storedAs })
      .from(media)
      .innerJoin(entities, eq(media.entityId, entities.id))
      .where(eq(entities.projectId, projectId))
      .all();
    // Members, invites, entities -> links and media rows all cascade.
    await db.delete(projects).where(eq(projects.id, projectId));

    const storedFileKeys = files.map((file) => file.storedAs);
    for (const keyChunk of splitIntoChunks(storedFileKeys, R2_MAX_KEYS_PER_DELETE)) {
      await context.env.MEDIA.delete(keyChunk);
    }
    return context.json({ ok: true });
  });
}
