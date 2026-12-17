// Markdown views of the database for agents: one document per entity, plus an index.
// Same format the local vault used, served through the agent API and MCP.
import {
  linkIds,
  handleFor,
  STORY_TYPE,
  type EntityTypeKey,
  type Field,
  type EntityTypeDefinition,
} from "@workspace/shared/model";

import { stripRefBrackets } from "./refs";
import type { Entity, EntityTypeRow, Media, Project } from "./schema";

export type Snapshot = {
  projects: Project[];
  types: EntityTypeRow[];
  entities: Entity[];
  links: { sourceId: string; targetId: string; relation: string | null }[];
  media: Media[];
};

/** A node of TipTap's JSON document (the stored entity body). */
type JSONNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: JSONNode[];
};

/** One row of an entity's "Links to" or "Linked from" section. */
type LinkRow = { id: string; name: string; typeLabel: string; relation: string | null };

/** A type as the renderer needs it: stories plus the project's own types. */
type TypeSummary = Pick<EntityTypeDefinition, "key" | "label" | "plural">;

/** One search hit: the matching entity, its score and a snippet of the body around the match. */
type SearchHit = { entity: Entity; score: number; snippet: string };

const MAX_BASENAME_LENGTH = 60;
const SNIPPET_CONTEXT_LENGTH = 60;
const BYTES_PER_KILOBYTE = 1024;
const BYTES_PER_MEGABYTE = 1024 * 1024;

/** "Sex Man" -> "sex-man". Unique across all entities so [[wikilinks]] resolve. */
function basenameFor(name: string) {
  const basename = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // accents split off by NFKD
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_BASENAME_LENGTH);
  if (basename === "") {
    return "untitled";
  }
  return basename;
}

/** "2 KB", "3.0 MB", "500 B". */
function formatFileSize(sizeInBytes: number) {
  if (sizeInBytes < BYTES_PER_KILOBYTE) {
    return `${sizeInBytes} B`;
  }
  if (sizeInBytes < BYTES_PER_MEGABYTE) {
    return `${Math.round(sizeInBytes / BYTES_PER_KILOBYTE)} KB`;
  }
  return `${(sizeInBytes / BYTES_PER_MEGABYTE).toFixed(1)} MB`;
}

/** A JSON string, which is also a valid YAML scalar. */
function yamlString(value: string) {
  return JSON.stringify(value);
}

/** A node attribute as text, or the fallback when the attribute is missing. */
function attributeText(value: unknown, fallback: string): string {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  // Editor attributes are always strings or numbers; anything else is shown as JSON.
  return JSON.stringify(value);
}

/** A numeric node attribute (heading level, list start), or the fallback. */
function attributeNumber(value: unknown, fallback: number) {
  if (typeof value === "number") {
    return value;
  }
  return fallback;
}

/** The media id in an "/api/media/<id>" URL, or undefined for any other URL. */
function mediaIdFromUrl(url: string) {
  const mediaUrlMatch = url.match(/\/api\/media\/([0-9a-f-]{36})/);
  if (!mediaUrlMatch) {
    return undefined;
  }
  return mediaUrlMatch[1];
}

/** The body document's top-level nodes. */
function bodyNodes(body: unknown): JSONNode[] | undefined {
  const document = body as JSONNode | null;
  return document?.content;
}

/** Strip [[ ]] brackets, a "|label" and a ".md" extension from a ref. */
function cleanRef(ref: string) {
  return stripRefBrackets(ref).replace(/\.md$/, "");
}

/** Apply bold, italic, strike, underline and link marks to a piece of text, in order. */
function applyMarks(text: string, marks: JSONNode["marks"] = []) {
  let markedText = text;
  for (const mark of marks) {
    if (mark.type === "bold") {
      markedText = `**${markedText}**`;
    } else if (mark.type === "italic") {
      markedText = `*${markedText}*`;
    } else if (mark.type === "strike") {
      markedText = `~~${markedText}~~`;
    } else if (mark.type === "underline") {
      markedText = `<u>${markedText}</u>`;
    } else if (mark.type === "link") {
      const href = mark.attrs?.href;
      if (href) {
        markedText = `[${markedText}](${attributeText(href, "")})`;
      }
    }
  }
  return markedText;
}

export class Renderer {
  readonly entityById: Map<string, Entity>;
  /** Each entity's wikilink basename, by entity id. */
  readonly basenameById = new Map<string, string>();
  private mediaById: Map<string, Media>;

  constructor(
    private snapshot: Snapshot,
    private mediaBaseUrl: string, // absolute URL prefix, e.g. https://app/api/media
  ) {
    this.entityById = new Map(snapshot.entities.map((entity) => [entity.id, entity]));
    this.mediaById = new Map(snapshot.media.map((mediaRow) => [mediaRow.id, mediaRow]));
    this.assignBasenames();
  }

  /** Oldest entity keeps the clean basename; later ones with the same name get a stable id suffix. */
  private assignBasenames() {
    const entitiesByBasename = new Map<string, Entity[]>();
    for (const entity of this.snapshot.entities) {
      const basename = basenameFor(entity.name);
      const entitiesWithSameBasename = entitiesByBasename.get(basename) ?? [];
      entitiesByBasename.set(basename, [...entitiesWithSameBasename, entity]);
    }

    for (const [basename, entitiesWithSameBasename] of entitiesByBasename) {
      entitiesWithSameBasename.sort(
        (first, second) => first.createdAt.getTime() - second.createdAt.getTime(),
      );
      entitiesWithSameBasename.forEach((entity, position) => {
        const isOldest = position === 0;
        if (isOldest) {
          this.basenameById.set(entity.id, basename);
        } else {
          this.basenameById.set(entity.id, `${basename}-${entity.id.slice(0, 6)}`);
        }
      });
    }
  }

  /** Accepts an id, "@handle", "handle", or a wikilink basename ("sex-man"). */
  resolve(ref: string, projectId?: string): Entity | undefined {
    const cleanedRef = cleanRef(ref);
    if (this.entityById.has(cleanedRef)) {
      return this.entityById.get(cleanedRef);
    }

    const candidates = this.entitiesInProject(projectId);
    const handle = handleFor(cleanedRef.replace(/^@/, ""));

    const byBasename = candidates.find((entity) => this.basenameById.get(entity.id) === cleanedRef);
    if (byBasename) {
      return byBasename;
    }
    const byHandle = candidates.find((entity) => handleFor(entity.name) === handle);
    if (byHandle) {
      return byHandle;
    }
    if (handle === "") {
      return undefined;
    }

    // A unique prefix of a handle is accepted; an ambiguous one isn't.
    const prefixMatches = candidates.filter((entity) => handleFor(entity.name).startsWith(handle));
    if (prefixMatches.length === 1) {
      return prefixMatches[0];
    }
    return undefined;
  }

  projects() {
    return this.snapshot.projects;
  }

  /** Stories first, then the project's own types in their sidebar order. */
  typesOf(projectId: string | null): TypeSummary[] {
    const projectTypes = this.snapshot.types.filter((typeRow) => typeRow.projectId === projectId);
    return [STORY_TYPE, ...projectTypes];
  }

  private typeOf(entity: Entity): TypeSummary {
    const knownType = this.typesOf(entity.projectId).find((type) => type.key === entity.type);
    if (knownType) {
      return knownType;
    }
    return { key: entity.type, label: entity.type, plural: entity.type };
  }

  /** Folder name in the old vault layout: "characters", "secret-societies". */
  private folderName(entity: Entity) {
    return basenameFor(this.typeOf(entity).plural);
  }

  /** Find a project by id or (case-insensitive) name. */
  findProject(ref?: string) {
    if (!ref) {
      return undefined;
    }
    const lowercaseRef = ref.trim().toLowerCase();
    return this.snapshot.projects.find(
      (project) => project.id === ref || project.name.toLowerCase() === lowercaseRef,
    );
  }

  /** A project's own type (with its starting fields), or undefined for stories and unknown keys. */
  findProjectType(projectId: string, key: string) {
    return this.snapshot.types.find(
      (typeRow) => typeRow.projectId === projectId && typeRow.key === key,
    );
  }

  entitiesInProject(projectId?: string) {
    if (!projectId) {
      return this.snapshot.entities;
    }
    return this.snapshot.entities.filter((entity) => entity.projectId === projectId);
  }

  projectName(entity: Entity) {
    const project = this.snapshot.projects.find((candidate) => candidate.id === entity.projectId);
    return project?.name ?? "(no project)";
  }

  projectList() {
    if (this.snapshot.projects.length === 0) {
      return "No projects yet.";
    }
    const projectLines = this.snapshot.projects.map((project) => this.projectListLine(project));
    return ["# Projects", "", ...projectLines].join("\n");
  }

  /** "- **World** (id `world`): 1 story (`story`), 3 characters (`character`) · updated 2026-10-20" */
  private projectListLine(project: Project) {
    const projectEntities = this.entitiesInProject(project.id);
    const countParts: string[] = [];
    for (const type of this.typesOf(project.id)) {
      const count = projectEntities.filter((entity) => entity.type === type.key).length;
      if (count === 0) {
        continue;
      }
      let typeName = type.plural;
      if (count === 1) {
        typeName = type.label;
      }
      countParts.push(`${count} ${typeName.toLowerCase()} (\`${type.key}\`)`);
    }

    let countsText = countParts.join(", ");
    if (countsText === "") {
      countsText = "empty";
    }
    const updatedDate = project.updatedAt.toISOString().slice(0, 10);
    return `- **${project.name}** (id \`${project.id}\`): ${countsText} · updated ${updatedDate}`;
  }

  /** "[[basename|Name]]", or "fallback (deleted)" when the entity no longer exists. */
  private wikilink(entityId: string, fallback: string) {
    const entity = this.entityById.get(entityId);
    if (!entity) {
      return `${fallback} (deleted)`;
    }
    return `[[${this.basenameById.get(entityId)}|${entity.name}]]`;
  }

  fieldValue(field: Field) {
    if (!field.value) {
      return "";
    }
    if (field.kind !== "entity") {
      return field.value;
    }
    const linkedEntities = linkIds(field).map((linkedId) => this.wikilink(linkedId, "?"));
    return linkedEntities.join(", ");
  }

  private mediaUrl(mediaRow: Media) {
    return `${this.mediaBaseUrl}/${mediaRow.id}`;
  }

  /** Inline nodes (text, chips, field refs) as one line of markdown. */
  private inlineMarkdown(nodes: JSONNode[] = []): string {
    return nodes.map((node) => this.inlineNode(node)).join("");
  }

  private inlineNode(node: JSONNode): string {
    switch (node.type) {
      case "text":
        return applyMarks(node.text ?? "", node.marks);
      case "hardBreak":
        return "  \n";
      case "entityMention":
        return this.wikilink(
          attributeText(node.attrs?.id, ""),
          attributeText(node.attrs?.label, "?"),
        );
      case "fieldRef":
        return this.fieldReference(node);
      default:
        return this.inlineMarkdown(node.content);
    }
  }

  /** A live field reference: the current value plus a hidden marker naming its source. */
  private fieldReference(node: JSONNode) {
    const owner = this.entityById.get(attributeText(node.attrs?.id, ""));
    const key = attributeText(node.attrs?.key, "");

    let ownerHandle = "?";
    if (owner) {
      ownerHandle = handleFor(owner.name);
    }
    const marker = `<!--@${ownerHandle}.${key}-->`;

    if (!owner) {
      return `${attributeText(node.attrs?.label, "?")} (deleted)${marker}`;
    }
    if (key === "name") {
      return `${owner.name}${marker}`;
    }

    const field = owner.fields.find((candidate) => candidate.key === key);
    let value = "";
    if (field) {
      value = this.fieldValue(field);
    }
    if (value === "") {
      value = `${owner.name}.${key} (empty)`;
    }
    return `${value}${marker}`;
  }

  private imageMarkdown(attrs: Record<string, unknown> = {}) {
    const source = attributeText(attrs.src, "");
    const mediaId = mediaIdFromUrl(source);

    let mediaRow: Media | undefined;
    if (mediaId) {
      mediaRow = this.mediaById.get(mediaId);
    }

    const fallbackAlt = mediaRow?.filename ?? "image";
    const altText = attributeText(attrs.alt, fallbackAlt).replace(/[[\]]/g, "");
    if (!mediaRow) {
      return `![${altText}](missing image)`;
    }
    return `![${altText}](${this.mediaUrl(mediaRow)})`;
  }

  /** Block nodes as markdown lines, with a blank line after each block. */
  private blockLines(nodes: JSONNode[] = []): string[] {
    const lines: string[] = [];
    for (const node of nodes) {
      const isKnownBlock = this.appendBlock(node, lines);
      if (isKnownBlock) {
        lines.push("");
      }
    }
    return lines;
  }

  /**
   * Add one block's lines. Returns false for unknown nodes, whose children are added in place
   * without a blank line after them.
   */
  private appendBlock(node: JSONNode, lines: string[]): boolean {
    switch (node.type) {
      case "paragraph":
        lines.push(this.inlineMarkdown(node.content));
        return true;
      case "heading": {
        // The entity's name is the h1, so body headings move down a level.
        const level = Math.min(6, attributeNumber(node.attrs?.level, 1) + 1);
        lines.push(`${"#".repeat(level)} ${this.inlineMarkdown(node.content)}`);
        return true;
      }
      case "blockquote":
        for (const quotedLine of this.blockLines(node.content)) {
          if (quotedLine === "") {
            lines.push(">");
          } else {
            lines.push(`> ${quotedLine}`);
          }
        }
        return true;
      case "bulletList":
      case "orderedList":
        this.appendList(node, lines);
        return true;
      case "horizontalRule":
        lines.push("---");
        return true;
      case "image":
        lines.push(this.imageMarkdown(node.attrs));
        return true;
      default:
        if (node.content) {
          lines.push(...this.blockLines(node.content));
        }
        return false;
    }
  }

  /** "- item" or "3. item"; an item's later paragraphs are indented under it. */
  private appendList(listNode: JSONNode, lines: string[]) {
    const isOrdered = listNode.type === "orderedList";
    const firstNumber = attributeNumber(listNode.attrs?.start, 1);
    const listItems = listNode.content ?? [];

    listItems.forEach((listItem, position) => {
      let bullet = "- ";
      if (isOrdered) {
        bullet = `${firstNumber + position}. `;
      }
      const itemLines = this.blockLines(listItem.content).filter((line) => line !== "");
      const [firstLine = "", ...laterLines] = itemLines;
      lines.push(bullet + firstLine);
      for (const laterLine of laterLines) {
        lines.push(`   ${laterLine}`);
      }
    });
  }

  /** The entity's outgoing and incoming links, skipping ones whose other end no longer exists. */
  private linkRows(entity: Entity) {
    const outgoing: LinkRow[] = [];
    const incoming: LinkRow[] = [];
    for (const link of this.snapshot.links) {
      if (link.sourceId === entity.id) {
        const row = this.linkRow(link.targetId, link.relation);
        if (row) {
          outgoing.push(row);
        }
      }
    }
    for (const link of this.snapshot.links) {
      if (link.targetId === entity.id) {
        const row = this.linkRow(link.sourceId, link.relation);
        if (row) {
          incoming.push(row);
        }
      }
    }
    return { outgoing, incoming };
  }

  private linkRow(otherEntityId: string, relation: string | null): LinkRow | null {
    const otherEntity = this.entityById.get(otherEntityId);
    if (!otherEntity) {
      return null;
    }
    const typeLabel = this.typeOf(otherEntity).label.toLowerCase();
    return { id: otherEntityId, name: otherEntity.name, typeLabel, relation };
  }

  /** Plain text of the body, for search. */
  bodyText(entity: Entity) {
    const bodyMarkdown = this.blockLines(bodyNodes(entity.body)).join("\n");
    return bodyMarkdown.replace(/<!--[^>]*-->/g, "");
  }

  entityMarkdown(entity: Entity) {
    const entityMedia = this.snapshot.media.filter((mediaRow) => mediaRow.entityId === entity.id);
    const { outgoing, incoming } = this.linkRows(entity);

    const bodyMarkdown = this.blockLines(bodyNodes(entity.body))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const bodyLines: string[] = [];
    if (bodyMarkdown !== "") {
      bodyLines.push(bodyMarkdown, "");
    }

    const allLines = [
      ...this.frontmatter(entity, entityMedia),
      `# ${entity.name}`,
      "",
      ...bodyLines,
      ...this.linkSection("Links to", outgoing),
      ...this.linkSection("Linked from", incoming),
      ...this.mediaSection(entity, entityMedia),
    ];
    return allLines.join("\n").replace(/\n+$/, "\n");
  }

  /** The YAML block at the top of an entity's markdown, ending with a blank line. */
  private frontmatter(entity: Entity, entityMedia: Media[]) {
    const fileName = `${this.folderName(entity)}/${this.basenameById.get(entity.id)}.md`;
    const lines = [
      "---",
      `id: ${yamlString(entity.id)}`,
      `type: ${entity.type}`,
      `type_label: ${yamlString(this.typeOf(entity).label)}`,
      `project: ${yamlString(this.projectName(entity))}`,
      `name: ${yamlString(entity.name)}`,
      `handle: ${yamlString(`@${handleFor(entity.name)}`)}`,
      `file: ${yamlString(fileName)}`,
      `status: ${entity.status}`,
      `created: ${yamlString(entity.createdAt.toISOString())}`,
      `updated: ${yamlString(entity.updatedAt.toISOString())}`,
    ];

    const coverMedia = entityMedia.find((mediaRow) => mediaRow.id === entity.coverId);
    if (coverMedia) {
      lines.push(`portrait: ${yamlString(this.mediaUrl(coverMedia))}`);
    }

    const fieldsWithKeys = entity.fields.filter((field) => field.key);
    if (fieldsWithKeys.length > 0) {
      lines.push("fields:");
      for (const field of fieldsWithKeys) {
        const isPlainKey = /^[A-Za-z_]\w*$/.test(field.key);
        let yamlKey = yamlString(field.key);
        if (isPlainKey) {
          yamlKey = field.key;
        }
        lines.push(`  ${yamlKey}: ${yamlString(this.fieldValue(field))}`);
      }
    }

    lines.push("---", "");
    return lines;
  }

  /** "## Links to" with one line per link, or nothing when there are no links. */
  private linkSection(title: string, rows: LinkRow[]) {
    if (rows.length === 0) {
      return [];
    }
    const rowLines = rows.map((row) => {
      let relationText = "";
      if (row.relation) {
        relationText = `: ${row.relation}`;
      }
      return `- ${this.wikilink(row.id, row.name)} (${row.typeLabel})${relationText}`;
    });
    return [`## ${title}`, "", ...rowLines, ""];
  }

  /** "## Media" with one line per file, or nothing when there are none. */
  private mediaSection(entity: Entity, entityMedia: Media[]) {
    if (entityMedia.length === 0) {
      return [];
    }
    const mediaLines = entityMedia.map((mediaRow) => {
      let portraitText = "";
      if (mediaRow.id === entity.coverId) {
        portraitText = " **portrait**";
      }
      const details = `${mediaRow.mime}, ${formatFileSize(mediaRow.size)}`;
      return `- [${mediaRow.filename}](${this.mediaUrl(mediaRow)}) (${details})${portraitText}`;
    });
    return ["## Media", "", ...mediaLines, ""];
  }

  /** One line per entity: handle, status, link count, filled fields. */
  summaryLine(entity: Entity) {
    const { outgoing, incoming } = this.linkRows(entity);

    const metaParts: string[] = [];
    if (entity.status === "draft") {
      metaParts.push("draft");
    }
    metaParts.push(`${outgoing.length + incoming.length} links`);
    for (const field of entity.fields) {
      if (field.key && field.value) {
        metaParts.push(`${field.key}: ${this.fieldValue(field)}`);
      }
    }

    const handle = handleFor(entity.name);
    return `- ${this.wikilink(entity.id, entity.name)} \`@${handle}\`: ${metaParts.join(" · ")}`;
  }

  indexMarkdown(options: { type?: EntityTypeKey; projectId?: string } = {}) {
    const projects = this.snapshot.projects.filter((project) => {
      if (!options.projectId) {
        return true;
      }
      return project.id === options.projectId;
    });
    const typeFilter = options.type;
    const hasTypeFilter = typeFilter !== undefined && typeFilter !== "";
    const totalEntities = this.entitiesInProject(options.projectId).length;
    const lines = [
      "# Index",
      "",
      `${totalEntities} entities. Fetch any of them with get_entity using the [[basename]], @handle or id.`,
      "",
    ];

    for (const project of projects) {
      lines.push(`## Project: ${project.name}`, "", `id: \`${project.id}\``, "");
      for (const type of this.typesOf(project.id)) {
        const isFilteredOut = hasTypeFilter && type.key !== typeFilter;
        if (isFilteredOut) {
          continue;
        }
        const entitiesOfType = this.entitiesInProject(project.id)
          .filter((entity) => entity.type === type.key)
          .sort((first, second) => first.name.localeCompare(second.name));
        if (entitiesOfType.length === 0) {
          continue;
        }
        const summaryLines = entitiesOfType.map((entity) => this.summaryLine(entity));
        lines.push(`### ${type.plural} (${entitiesOfType.length})`, "", ...summaryLines, "");
      }
    }
    return lines.join("\n");
  }

  /** Entities matching the query, best first: name matches, then fields, then body text. */
  search(query: string, limit = 20, projectId?: string): SearchHit[] {
    const lowercaseQuery = query.trim().toLowerCase();
    if (lowercaseQuery === "") {
      return [];
    }

    const hits: SearchHit[] = [];
    for (const entity of this.entitiesInProject(projectId)) {
      const bodyText = this.bodyText(entity);
      const { score, bodyMatchPosition } = this.scoreEntity(entity, bodyText, lowercaseQuery);
      if (score === 0) {
        continue;
      }

      let snippet = "";
      const isBodyMatch = bodyMatchPosition >= 0;
      if (isBodyMatch) {
        snippet = this.snippetAround(bodyText, bodyMatchPosition, lowercaseQuery.length);
      }
      hits.push({ entity, score, snippet });
    }

    hits.sort((first, second) => second.score - first.score);
    return hits.slice(0, limit);
  }

  /**
   * How well an entity matches: 10 for an exact name or handle, 5 for part of the name, plus 3 for
   * a field match and 1 for a body match. Also where the query starts in the body text (-1 if not).
   */
  private scoreEntity(entity: Entity, bodyText: string, lowercaseQuery: string) {
    const lowercaseName = entity.name.toLowerCase();
    const fieldText = entity.fields
      .map((field) => `${field.key}: ${this.fieldValue(field)}`)
      .join("\n");

    let score = 0;
    const isNameMatch =
      lowercaseName === lowercaseQuery || handleFor(entity.name) === handleFor(lowercaseQuery);
    if (isNameMatch) {
      score += 10;
    } else if (lowercaseName.includes(lowercaseQuery)) {
      score += 5;
    }
    if (fieldText.toLowerCase().includes(lowercaseQuery)) {
      score += 3;
    }
    const bodyMatchPosition = bodyText.toLowerCase().indexOf(lowercaseQuery);
    if (bodyMatchPosition >= 0) {
      score += 1;
    }
    return { score, bodyMatchPosition };
  }

  /** "…text around the match…", on one line. */
  private snippetAround(text: string, matchPosition: number, matchLength: number) {
    const start = Math.max(0, matchPosition - SNIPPET_CONTEXT_LENGTH);
    const end = matchPosition + matchLength + SNIPPET_CONTEXT_LENGTH;
    const surroundingText = text.slice(start, end).replace(/\s+/g, " ").trim();
    return `…${surroundingText}…`;
  }
}

export const AGENT_GUIDE = `Scenario Writer: a story-writing tool where text links to entities: stories, plus each project's own
entity types (by default characters, events and places; projects can rename them or add more).

Every entity has: id, type, name, an @handle (name lowercased, non-alphanumerics removed),
status (draft|active), user-defined fields, and a markdown body.

Conventions in entity markdown:
- [[basename|Display Name]] is a link to another entity. Pass the basename (or @handle, or id) to get_entity.
- 52<!--@sexman.age--> is a live field reference. The text shows the current value; the comment names the source.
- "Links to" / "Linked from" sections are the complete link graph; ": label" is the relation (e.g. mom, location).
- Media URLs need the same bearer token.

The data is split into projects (separate story worlds). Start with list_projects, then get_index
(optionally for one project), then get_entity for details, or search for text.`;
