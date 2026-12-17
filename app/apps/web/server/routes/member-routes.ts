// Sharing: who is in a project. Owners add and remove editors; editors can leave.
import { and, asc, eq } from "drizzle-orm";

import { roleInProject } from "../access";
import { normalizeEmail } from "../auth";
import { getDb } from "../db";
import type { ApiApp } from "../hono-types";
import { currentUserId, notFound, readJsonBodyOrEmpty } from "../http-helpers";
import { projectMembers, users } from "../schema";

export function registerMemberRoutes(app: ApiApp) {
  app.get("/api/projects/:id/members", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (!role) {
      return notFound(context);
    }

    const members = await db
      .select({ userId: users.id, email: users.email, name: users.name, role: projectMembers.role })
      .from(projectMembers)
      .innerJoin(users, eq(projectMembers.userId, users.id))
      .where(eq(projectMembers.projectId, projectId))
      .orderBy(asc(projectMembers.createdAt))
      .all();
    return context.json({ role, members });
  });

  // Owner adds someone with an account (see `bun run set-password`) to the project as an editor.
  app.post("/api/projects/:id/members", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const role = await roleInProject(db, currentUserId(context), projectId);
    if (role !== "owner") {
      return notFound(context);
    }

    const requestBody = (await readJsonBodyOrEmpty(context)) as { email?: unknown };
    let email = "";
    if (typeof requestBody.email === "string") {
      email = normalizeEmail(requestBody.email);
    }

    let user: { id: string; email: string; name: string | null } | undefined = undefined;
    if (email) {
      user = await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(eq(users.email, email))
        .get();
    }
    if (!user) {
      return context.json({ error: "No account with that email." }, 400);
    }

    await db
      .insert(projectMembers)
      .values({ projectId, userId: user.id, role: "editor", createdAt: new Date() })
      .onConflictDoNothing();
    return context.json({ added: { userId: user.id, email: user.email, name: user.name } });
  });

  app.delete("/api/projects/:id/members/:userId", async (context) => {
    const db = getDb(context.env);
    const projectId = context.req.param("id");
    const targetUserId = context.req.param("userId");
    const myUserId = currentUserId(context);
    const myRole = await roleInProject(db, myUserId, projectId);

    // Owners remove editors; anyone can remove themselves (leave), except the owner.
    const isOwnerRemovingSomeoneElse = myRole === "owner" && targetUserId !== myUserId;
    const isEditorLeaving = myRole === "editor" && targetUserId === myUserId;
    const isAllowed = isOwnerRemovingSomeoneElse || isEditorLeaving;
    if (!isAllowed) {
      if (!myRole) {
        return notFound(context);
      }
      return context.json({ error: "Not allowed." }, 403);
    }

    await db
      .delete(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, targetUserId),
          eq(projectMembers.role, "editor"),
        ),
      );
    return context.json({ ok: true });
  });
}
