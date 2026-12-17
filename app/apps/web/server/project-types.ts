import { DEFAULT_TYPES, type EntityTypeDefinition } from "@workspace/shared/model";
import { asc, eq } from "drizzle-orm";

import type { Db } from "./db";
import { entityTypes, type EntityTypeRow } from "./schema";

// A project's entity types (Character, Event, Place, and anything people add).

export function toTypeDefinition(row: EntityTypeRow): EntityTypeDefinition {
  return {
    key: row.key,
    label: row.label,
    plural: row.plural,
    icon: row.icon,
    color: row.color,
    fields: row.fields,
    sort: row.sort,
  };
}

/** A project's types, in the order people arranged them. */
export async function projectTypes(db: Db, projectId: string) {
  const rows = await db
    .select()
    .from(entityTypes)
    .where(eq(entityTypes.projectId, projectId))
    .orderBy(asc(entityTypes.sort), asc(entityTypes.createdAt))
    .all();
  return rows.map(toTypeDefinition);
}

/** The insert that gives a new project the default types. Run it in the project's batch. */
export function seedTypes(db: Db, projectId: string, now: Date) {
  const rows = DEFAULT_TYPES.map((typeDefinition) => ({
    ...typeDefinition,
    projectId,
    createdAt: now,
  }));
  return db.insert(entityTypes).values(rows);
}

/** Labels must be unique in a project (ignoring case), and "Story" is taken. */
export function isLabelTaken(types: EntityTypeDefinition[], label: string, exceptKey?: string) {
  const lowerCaseLabel = label.toLowerCase();
  if (lowerCaseLabel === "story" || lowerCaseLabel === "stories") {
    return true;
  }
  return types.some((typeDefinition) => {
    if (typeDefinition.key === exceptKey) {
      return false;
    }
    const labelMatches = typeDefinition.label.toLowerCase() === lowerCaseLabel;
    const pluralMatches = typeDefinition.plural.toLowerCase() === lowerCaseLabel;
    return labelMatches || pluralMatches;
  });
}
