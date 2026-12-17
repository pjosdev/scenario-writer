// The tools the MCP server offers, as agents see them in tools/list: read tools for every token,
// write tools only for tokens made with write access.
import { TYPE_COLORS, TYPE_ICONS } from "@workspace/shared/model";

const PROJECT_ARG = {
  type: "string",
  description: "Project id or name (from list_projects). Omit for all projects.",
};

export const READ_TOOLS = [
  {
    name: "list_projects",
    description:
      "List projects (separate story worlds) with their ids and entity counts. Start here.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_index",
    description:
      "List entities grouped by project and type, with @handle, status, link count and filled-in fields.",
    inputSchema: {
      type: "object",
      properties: {
        project: PROJECT_ARG,
        type: {
          type: "string",
          description: "A type key from list_projects, e.g. story or character.",
        },
      },
    },
  },
  {
    name: "get_entity",
    description:
      "Full markdown for one entity: frontmatter fields, body text, links to/from, media. Accepts an id, @handle, or [[basename]]. Pass project when a handle exists in several projects.",
    inputSchema: {
      type: "object",
      properties: { ref: { type: "string" }, project: PROJECT_ARG },
      required: ["ref"],
    },
  },
  {
    name: "search",
    description:
      "Find entities whose name, fields or body text contain the query. Returns matches with snippets.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, project: PROJECT_ARG, limit: { type: "number" } },
      required: ["query"],
    },
  },
];

const FIELDS_ARG = {
  type: "object",
  description:
    'Field values by key. "text" for text; "@handle" or "[[basename]]" makes a link; ["@a", "@b"] a multi-link; { "text": "@not a link" } forces text; null removes the field. Existing link fields take refs (comma-separated). Linked entities must exist first.',
  additionalProperties: true,
};

const BODY_DESCRIPTION =
  "Markdown: paragraphs (blank line between), # headings, - or 1. lists, > quotes, --- rules, **bold**, *italic*. [[basename]] or [[@handle]] inserts a link chip; {{@handle.field}} a live field value. Every ref must resolve.";

export const WRITE_TOOLS = [
  {
    name: "create_project",
    description:
      "Create a project (a separate story world). It starts with Character, Event and Place types and one empty story.",
    inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  {
    name: "save_type",
    description:
      "Create an entity type in a project, or update one (pass its key as `type`). `fields` are the starting fields new entities of the type get; passing it replaces the whole list.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project id or name." },
        type: { type: "string", description: "Key of an existing type to update. Omit to create." },
        label: {
          type: "string",
          description: 'Singular name, e.g. "Faction". Required to create.',
        },
        plural: { type: "string" },
        icon: { type: "string", enum: [...TYPE_ICONS] },
        color: { type: "string", enum: [...TYPE_COLORS] },
        fields: {
          type: "object",
          description:
            'Starting fields: key -> "text", "link", "links", or "link:<typeKey>" / "links:<typeKey>" to say what they link to. E.g. { "leader": "link:character", "members": "links:character", "founded": "text" }.',
          additionalProperties: { type: "string" },
        },
      },
      required: ["project"],
    },
  },
  {
    name: "create_entity",
    description:
      "Create an entity (or a story). Gets its type's starting fields, then `fields` on top. Fails if one with the same handle and type already exists: use update_entity.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project id or name." },
        type: {
          type: "string",
          description: 'A type key from list_projects (e.g. "character"), or "story".',
        },
        name: { type: "string" },
        fields: FIELDS_ARG,
        body: { type: "string", description: BODY_DESCRIPTION },
        status: { type: "string", enum: ["draft", "active"], description: "Default draft." },
      },
      required: ["project", "type", "name"],
    },
  },
  {
    name: "update_entity",
    description:
      "Change an entity: rename, set or remove fields (others are kept), replace or append to the body, set status.",
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "id, @handle or [[basename]]." },
        project: {
          type: "string",
          description: "Project id or name (needed if the handle exists in several).",
        },
        name: { type: "string" },
        fields: FIELDS_ARG,
        body: { type: "string", description: `Replaces the body. ${BODY_DESCRIPTION}` },
        append_body: {
          type: "string",
          description: "Added after the existing body. Same format as body.",
        },
        status: { type: "string", enum: ["draft", "active"] },
      },
      required: ["ref"],
    },
  },
  {
    name: "create_upload_link",
    description:
      "For files on your computer: returns an upload URL for one entity's gallery (valid 15 minutes, any number of files). Then run `curl -F file=@/path/to/file <url>` (repeat -F file=@... for several). Images, video, audio, PDF; 50MB per file. The entity's first image becomes its portrait automatically; set_portrait makes the last image uploaded with this link the portrait.",
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "id, @handle or [[basename]] of the entity." },
        project: {
          type: "string",
          description: "Project id or name (needed if the handle exists in several).",
        },
        set_portrait: { type: "boolean" },
      },
      required: ["ref"],
    },
  },
  {
    name: "upload_image",
    description:
      "Add an image to an entity's gallery from a URL (the server downloads it) or small base64 data. For files on your computer use create_upload_link instead. The entity's first image becomes its portrait automatically; set_portrait makes this one the portrait.",
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "id, @handle or [[basename]] of the entity." },
        project: {
          type: "string",
          description: "Project id or name (needed if the handle exists in several).",
        },
        url: { type: "string", description: "http(s) URL of the image." },
        data: {
          type: "string",
          description: "Base64 image bytes (instead of url). A data: URL also works.",
        },
        filename: {
          type: "string",
          description: 'e.g. "mara-portrait.png". Defaults to the URL\'s file name.',
        },
        set_portrait: { type: "boolean" },
      },
      required: ["ref"],
    },
  },
  {
    name: "delete_entity",
    description:
      "Delete an entity and its media. Links to it elsewhere stay in the text as broken chips the writer can fix.",
    inputSchema: {
      type: "object",
      properties: { ref: { type: "string" }, project: { type: "string" } },
      required: ["ref"],
    },
  },
];

/** Added to the server instructions for write tokens. */
export const WRITE_GUIDE = `

Write access: create_project, save_type, create_entity, update_entity, delete_entity, create_upload_link (local
files, sent with curl), upload_image (from a URL). Create entities before
linking to them (a link to something that doesn't exist is an error, not a broken chip). Links come from
link fields (relation = the field key, e.g. leader) and from [[ref]] chips in body text.`;

export function isWriteTool(toolName: unknown) {
  return WRITE_TOOLS.some((tool) => tool.name === toolName);
}
