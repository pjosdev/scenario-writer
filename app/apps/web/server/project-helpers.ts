import { eq } from "drizzle-orm";

import type { Db } from "./db";
import { projects } from "./schema";

/** Bumps a project's "last edited" time (the projects list is sorted by it). */
export async function touchProject(db: Db, projectId: string | null) {
  if (!projectId) {
    return;
  }
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
}

/** The TipTap document new stories and entities start with: one empty paragraph. */
export function emptyDocument() {
  return { type: "doc", content: [{ type: "paragraph" }] };
}
