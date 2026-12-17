// Access model: users belong to projects (owner | editor). Every route that touches a project,
// entity or media file checks membership with these; anything you're not a member of is a 404.
import { and, eq } from "drizzle-orm";

import type { Db } from "./db";
import { entities, media, projectMembers } from "./schema";

/** The user's role in a project ("owner" | "editor"), or null if they aren't a member. */
export async function roleInProject(db: Db, userId: string, projectId: string | null | undefined) {
  if (!projectId) {
    return null;
  }
  const membership = await db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .get();
  return membership?.role ?? null;
}

/** The entity's project and the user's role in it, if the user is a member of that project. */
export async function findEntityMembership(db: Db, userId: string, entityId: string) {
  const membershipRow = await db
    .select({ projectId: entities.projectId, role: projectMembers.role })
    .from(entities)
    .innerJoin(
      projectMembers,
      and(eq(projectMembers.projectId, entities.projectId), eq(projectMembers.userId, userId)),
    )
    .where(eq(entities.id, entityId))
    .get();
  return membershipRow ?? null;
}

/** The media row, if the user is a member of the project its entity belongs to. */
export async function findAccessibleMedia(db: Db, userId: string, mediaId: string) {
  const row = await db
    .select({ media })
    .from(media)
    .innerJoin(entities, eq(media.entityId, entities.id))
    .innerJoin(
      projectMembers,
      and(eq(projectMembers.projectId, entities.projectId), eq(projectMembers.userId, userId)),
    )
    .where(eq(media.id, mediaId))
    .get();
  if (!row) {
    return null;
  }
  return row.media;
}

/** Ids of every project the user is a member of. */
export async function memberProjectIds(db: Db, userId: string) {
  const memberships = await db
    .select({ id: projectMembers.projectId })
    .from(projectMembers)
    .where(eq(projectMembers.userId, userId))
    .all();
  return memberships.map((membership) => membership.id);
}
