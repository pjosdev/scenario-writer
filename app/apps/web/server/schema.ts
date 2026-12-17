import type { EntityTypeKey, Field, TypeColor, TypeIconName } from "@workspace/shared/model";
import type { ShortcutLetters } from "@workspace/shared/shortcuts";
import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";

export type { EntityTypeKey } from "@workspace/shared/model";

// A project is a separate world: its own stories, characters, events and places.
export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// A project's entity types (Character, Event, Place, or anything people add). Stories are built in
// and not listed here. `key` is what entities.type holds; it never changes, so renaming a type is free.
export const entityTypes = sqliteTable(
  "entity_types",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    plural: text("plural").notNull(),
    icon: text("icon").$type<TypeIconName>().notNull(),
    color: text("color").$type<TypeColor>().notNull(),
    // Starting fields for new entities of this type.
    fields: text("fields", { mode: "json" }).$type<Field[]>().notNull().default([]),
    sort: integer("sort").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.key] })],
);

// Everything is an entity: stories, and whatever types the project has.
// `body` is TipTap JSON; entityMention/fieldRef nodes inside it are the source of truth for links,
// along with entity-kind `fields`.
export const entities = sqliteTable(
  "entities",
  {
    id: text("id").primaryKey(),
    // Nullable only at the SQL level (SQLite can't ADD a NOT NULL column to existing rows without a
    // table rebuild, and a rebuild would cascade-delete links/media). The API always sets it.
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    type: text("type").$type<EntityTypeKey>().notNull(), // "story" or an entity_types key in the same project
    name: text("name").notNull(),
    fields: text("fields", { mode: "json" }).$type<Field[]>().notNull().default([]),
    body: text("body", { mode: "json" }).$type<unknown>(),
    status: text("status", { enum: ["draft", "active"] })
      .notNull()
      .default("draft"),
    // Portrait image (a media id). Shown in the header and inside chips.
    coverId: text("cover_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("entities_type_idx").on(table.type),
    index("entities_project_idx").on(table.projectId),
  ],
);

// Derived on every save from chips, field references and entity-kind fields.
// `relation` is the optional label ("mom", or a field key like "location").
export const links = sqliteTable(
  "links",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceId: text("source_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    targetId: text("target_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    relation: text("relation"),
  },
  (table) => [
    index("links_source_idx").on(table.sourceId),
    index("links_target_idx").on(table.targetId),
  ],
);

// Files attached to an entity. Bytes live in R2 (the MEDIA bucket) under `storedAs`.
export const media = sqliteTable(
  "media",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    storedAs: text("stored_as").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("media_entity_idx").on(table.entityId)],
);

// ---------- accounts ----------

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(), // stored lowercased
  name: text("name"),
  // Null until one is set with `bun run set-password`.
  passwordHash: text("password_hash"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  // The letters they chose for their shortcuts (see packages/shared/src/shortcuts.ts). Null: all defaults.
  shortcutLetters: text("shortcut_letters", { mode: "json" }).$type<ShortcutLetters>(),
});

// Server-side sessions; the cookie holds the raw token, we store only its SHA-256.
export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

// One-time links: "join" creates an account (optionally into a project), "reset" sets a new password.
export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    email: text("email").notNull(),
    purpose: text("purpose", { enum: ["join", "reset"] })
      .notNull()
      .default("join"),
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("invites_email_idx").on(table.email)],
);

// Who can see a project. Owners can rename/delete/share; editors can edit content.
export const projectMembers = sqliteTable(
  "project_members",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "editor"] }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId] }),
    index("members_user_idx").on(table.userId),
  ],
);

// Agent tokens (MCP / agent API), per user: read-only unless made with write access.
// Stored hashed; the raw token is shown once on creation.
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Write tokens can also create and edit projects, types and entities through MCP.
    canWrite: integer("can_write", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("api_tokens_user_idx").on(table.userId)],
);

// Failed logins per IP and per email, for lockout.
export const loginAttempts = sqliteTable("login_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  firstAt: integer("first_at", { mode: "timestamp_ms" }).notNull(),
});

export type User = typeof users.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Entity = typeof entities.$inferSelect;
export type Media = typeof media.$inferSelect;
export type Link = typeof links.$inferSelect;
export type EntityTypeRow = typeof entityTypes.$inferSelect;

// Short-lived upload addresses for agents: an MCP tool can't read files on the agent's computer, so it
// hands out one of these and the agent sends files with a normal multipart upload (`curl -F file=@...`).
// Each link is for one entity, as its creator, and works until it expires (several files are fine).
export const uploadLinks = sqliteTable("upload_links", {
  tokenHash: text("token_hash").primaryKey(),
  entityId: text("entity_id")
    .notNull()
    .references(() => entities.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // Makes the last image uploaded with this link the entity's cover.
  shouldUseLastImageAsCover: integer("set_portrait", { mode: "boolean" }).notNull().default(false),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});
