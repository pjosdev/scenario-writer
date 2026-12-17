// Write tools (write tokens only). Each one calls the app's own API as the token's owner, so it gets
// exactly the checks, link syncing and validation the app's own requests do.
import { handleFor, STORY, startingFieldsFor, type Field } from "@workspace/shared/model";

import { applyFields, parseBody, type ResolveRef } from "../compose";
import { stripRefBrackets } from "../refs";
import type { Renderer } from "../render";
import { readImage } from "./image-upload";
import {
  apiErrorOr,
  errorResult,
  textResult,
  type ApiCallResult,
  type McpContext,
  type ToolArguments,
  type ToolResult,
} from "./mcp-context";

type ProjectSummary = { id: string; name: string };
type CreatedProject = { id: string; name: string };
type SavedType = {
  key: string;
  label: string;
  plural: string;
  icon: string;
  color: string;
  fields: Field[];
};
type CreatedEntity = { id: string };
type UploadLink = { url: string; expiresAt: string };
type UploadedMedia = { id: string; filename: string; mime: string; size: number };
type UploadResponse = { media: UploadedMedia[]; coverId: string | null };
type BodyBlock = { type: string; content?: unknown[] };

/** Runs a write tool. Returns null if `toolName` isn't one. */
export async function runWriteTool(
  context: McpContext,
  toolName: unknown,
  toolArguments: ToolArguments = {},
): Promise<ToolResult | null> {
  const renderer = await context.loadRenderer();

  let project: ProjectSummary | undefined;
  if (toolArguments.project) {
    project = renderer.findProject(String(toolArguments.project));
    if (!project) {
      return errorResult(
        `No project matches "${String(toolArguments.project)}". Use list_projects.`,
      );
    }
  }

  switch (toolName) {
    case "create_project":
      return createProject(context, toolArguments);
    case "save_type":
      return saveType(context, toolArguments, project);
    case "create_entity":
      return createEntity(context, renderer, toolArguments, project);
    case "update_entity":
      return updateEntity(context, renderer, toolArguments, project);
    case "create_upload_link":
      return createUploadLink(context, renderer, toolArguments, project);
    case "upload_image":
      return uploadImage(context, renderer, toolArguments, project);
    case "delete_entity":
      return deleteEntity(context, renderer, toolArguments, project);
    default:
      return null;
  }
}

/** The saved entity as markdown, from a fresh snapshot (so it shows the new links). */
async function showSavedEntity(context: McpContext, entityId: string) {
  const freshRenderer = await context.loadRenderer();
  const entity = freshRenderer.entityById.get(entityId);
  if (!entity) {
    return textResult("Saved.");
  }
  return textResult(freshRenderer.entityMarkdown(entity));
}

function noEntityMessage(toolArguments: ToolArguments) {
  return `No entity matches "${String(toolArguments.ref)}". Use get_index or search.`;
}

function nothingSavedMessage(problems: string[]) {
  return `Nothing was saved.\n${problems.join("\n")}`;
}

function missingRefProblems(missingRefs: string[]) {
  return missingRefs.map((missingRef) => `Body: nothing matches ${missingRef}.`);
}

// ---------- create_project ----------

async function createProject(context: McpContext, toolArguments: ToolArguments) {
  const response = await context.callApi("POST", "/api/projects", {
    name: String(toolArguments.name ?? ""),
  });
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't create the project."));
  }
  const createdProject = response.responseBody as CreatedProject;
  return textResult(
    `Created project **${createdProject.name}** (id \`${createdProject.id}\`) with types character, event, place and one empty story.`,
  );
}

// ---------- save_type ----------

const TYPE_FIELD_SPEC = /^(text|link|links)(?::([a-z0-9]+))?$/;

/**
 * save_type's `fields` argument -> starting fields, or an error message for the agent.
 * { "leader": "link:character", "members": "links:character", "founded": "text" }
 */
function parseTypeFieldSpec(spec: unknown): { fields: Field[] } | { error: string } {
  if (spec === undefined) {
    return { fields: [] };
  }
  const isPlainObject = typeof spec === "object" && spec !== null && !Array.isArray(spec);
  if (!isPlainObject) {
    return { error: 'fields must be an object like { "leader": "link:character" }.' };
  }

  const fields: Field[] = [];
  for (const [key, rawKind] of Object.entries(spec)) {
    const specMatch = String(rawKind).trim().match(TYPE_FIELD_SPEC);
    if (!specMatch) {
      return {
        error: `Field "${key}": use "text", "link", "links", "link:<typeKey>" or "links:<typeKey>".`,
      };
    }

    const kindWord = specMatch[1];
    const refType = specMatch[2];
    if (kindWord === "text") {
      fields.push({ key, kind: "text", value: "" });
      continue;
    }

    const linkField: Field = { key, kind: "entity", value: "" };
    if (kindWord === "links") {
      linkField.multi = true;
    }
    if (refType) {
      linkField.refType = refType;
    }
    fields.push(linkField);
  }
  return { fields };
}

/** "leader (link:character)", "members (links:character)", "founded (text)". */
function describeStartingField(field: Field) {
  if (field.kind === "text") {
    return `${field.key} (text)`;
  }
  const linkWord = field.multi ? "links" : "link";
  let refTypeSuffix = "";
  if (field.refType) {
    refTypeSuffix = `:${field.refType}`;
  }
  return `${field.key} (${linkWord}${refTypeSuffix})`;
}

async function saveType(
  context: McpContext,
  toolArguments: ToolArguments,
  project: ProjectSummary | undefined,
) {
  if (!project) {
    return errorResult("project is required.");
  }

  const fieldSpec = parseTypeFieldSpec(toolArguments.fields);
  if ("error" in fieldSpec) {
    return errorResult(fieldSpec.error);
  }

  const typePatch: Record<string, unknown> = {
    label: toolArguments.label,
    plural: toolArguments.plural,
    icon: toolArguments.icon,
    color: toolArguments.color,
  };
  // Leaving `fields` out keeps the type's current starting fields.
  if (toolArguments.fields !== undefined) {
    typePatch.fields = fieldSpec.fields;
  }

  // Passing `type` (an existing type's key) updates that type; leaving it out creates a new one.
  const isUpdate = Boolean(toolArguments.type);
  if (isUpdate) {
    const typeKey = String(toolArguments.type);
    const response = await updateType(context, project, typeKey, typePatch);
    if (!response.ok) {
      const failureMessage = `No type "${typeKey}" in ${project.name}.`;
      return errorResult(apiErrorOr(response.responseBody, failureMessage));
    }
    return savedTypeResult(response, "Updated");
  }

  const response = await createType(context, project, typePatch);
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't create the type."));
  }
  return savedTypeResult(response, "Created");
}

function createType(
  context: McpContext,
  project: ProjectSummary,
  typePatch: Record<string, unknown>,
): Promise<ApiCallResult> {
  return context.callApi("POST", `/api/projects/${project.id}/types`, typePatch);
}

function updateType(
  context: McpContext,
  project: ProjectSummary,
  typeKey: string,
  typePatch: Record<string, unknown>,
): Promise<ApiCallResult> {
  const encodedTypeKey = encodeURIComponent(typeKey);
  return context.callApi("PATCH", `/api/projects/${project.id}/types/${encodedTypeKey}`, typePatch);
}

/** "Created type **Faction** (key `faction`, ...). Starting fields: leader (link:character)." */
function savedTypeResult(response: ApiCallResult, verb: "Created" | "Updated") {
  const savedType = response.responseBody as SavedType;
  let fieldList = savedType.fields.map(describeStartingField).join(", ");
  if (fieldList === "") {
    fieldList = "none";
  }
  return textResult(
    `${verb} type **${savedType.label}** (key \`${savedType.key}\`, plural ${savedType.plural}, ${savedType.icon}, ${savedType.color}). Starting fields: ${fieldList}.`,
  );
}

// ---------- create_entity / update_entity ----------

/** For writes, a ref must name the entity exactly (by id or handle): no unique-prefix guesses. */
function exactResolver(renderer: Renderer, projectId: string): ResolveRef {
  return (ref) => {
    const cleanRef = stripRefBrackets(ref).trim();

    const entity = renderer.resolve(cleanRef, projectId);
    if (!entity) {
      return undefined;
    }

    const matchesId = entity.id === cleanRef;
    const matchesHandle = handleFor(cleanRef.replace(/^@/, "")) === handleFor(entity.name);
    if (!matchesId && !matchesHandle) {
      return undefined;
    }

    return { id: entity.id, name: entity.name, type: entity.type, fields: entity.fields };
  };
}

async function createEntity(
  context: McpContext,
  renderer: Renderer,
  toolArguments: ToolArguments,
  project: ProjectSummary | undefined,
) {
  if (!project) {
    return errorResult("project is required.");
  }

  const typeKey = String(toolArguments.type ?? "");
  const typeRow = renderer.findProjectType(project.id, typeKey);
  if (typeKey !== STORY && !typeRow) {
    return errorResult(
      `No type "${typeKey}" in ${project.name}. Use list_projects, or save_type to add one.`,
    );
  }

  const entityName = String(toolArguments.name ?? "").trim();
  if (entityName === "") {
    return errorResult("name is required.");
  }

  const duplicate = renderer
    .entitiesInProject(project.id)
    .find((entity) => entity.type === typeKey && handleFor(entity.name) === handleFor(entityName));
  if (duplicate) {
    return errorResult(
      `${duplicate.name} (@${handleFor(duplicate.name)}) already exists in ${project.name}. Use update_entity.`,
    );
  }

  const resolve = exactResolver(renderer, project.id);
  const { fields, errors } = applyFields(
    startingFieldsFor(typeRow),
    toolArguments.fields ?? {},
    resolve,
  );

  let parsedBody: ReturnType<typeof parseBody> | null = null;
  if (typeof toolArguments.body === "string") {
    parsedBody = parseBody(toolArguments.body, resolve);
  }

  const problems = [...errors];
  if (parsedBody) {
    problems.push(...missingRefProblems(parsedBody.missing));
  }
  if (problems.length > 0) {
    return errorResult(nothingSavedMessage(problems));
  }

  const newEntity: Record<string, unknown> = {
    projectId: project.id,
    type: typeKey,
    name: entityName,
    fields,
  };
  if (parsedBody) {
    newEntity.body = parsedBody.doc;
  }
  newEntity.status = toolArguments.status === "active" ? "active" : "draft";

  const response = await context.callApi("POST", "/api/entities", newEntity);
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't create it."));
  }
  const createdEntity = response.responseBody as CreatedEntity;
  return showSavedEntity(context, createdEntity.id);
}

/** The body's blocks without empty paragraphs, so appended text doesn't follow a blank line. */
function nonEmptyBlocks(body: unknown): BodyBlock[] {
  const bodyDocument = body as { content?: BodyBlock[] } | null | undefined;
  const blocks = bodyDocument?.content ?? [];
  return blocks.filter((block) => {
    const isEmptyParagraph = block.type === "paragraph" && !block.content?.length;
    return !isEmptyParagraph;
  });
}

async function updateEntity(
  context: McpContext,
  renderer: Renderer,
  toolArguments: ToolArguments,
  project: ProjectSummary | undefined,
) {
  const entity = renderer.resolve(String(toolArguments.ref ?? ""), project?.id);
  if (!entity?.projectId) {
    return errorResult(noEntityMessage(toolArguments));
  }

  const resolve = exactResolver(renderer, entity.projectId);
  const patch: Record<string, unknown> = {};
  const problems: string[] = [];

  if (typeof toolArguments.name === "string" && toolArguments.name.trim() !== "") {
    patch.name = toolArguments.name.trim();
  }

  if (toolArguments.fields !== undefined) {
    const { fields, errors } = applyFields(entity.fields, toolArguments.fields ?? {}, resolve);
    problems.push(...errors);
    patch.fields = fields;
  }

  const replacesBody = typeof toolArguments.body === "string";
  const appendsToBody = typeof toolArguments.append_body === "string";
  if (replacesBody || appendsToBody) {
    const markdown = replacesBody ? toolArguments.body : toolArguments.append_body;
    const parsedBody = parseBody(markdown, resolve);
    problems.push(...missingRefProblems(parsedBody.missing));

    if (replacesBody) {
      patch.body = parsedBody.doc;
    } else {
      const existingBlocks = nonEmptyBlocks(entity.body);
      patch.body = { type: "doc", content: [...existingBlocks, ...parsedBody.doc.content] };
    }
  }

  if (toolArguments.status === "draft" || toolArguments.status === "active") {
    patch.status = toolArguments.status;
  }

  if (problems.length > 0) {
    return errorResult(nothingSavedMessage(problems));
  }
  if (Object.keys(patch).length === 0) {
    return errorResult("Nothing to change: pass name, fields, body, append_body or status.");
  }

  const response = await context.callApi("PATCH", `/api/entities/${entity.id}`, patch);
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't save it."));
  }
  return showSavedEntity(context, entity.id);
}

// ---------- media ----------

async function createUploadLink(
  context: McpContext,
  renderer: Renderer,
  toolArguments: ToolArguments,
  project: ProjectSummary | undefined,
) {
  const entity = renderer.resolve(String(toolArguments.ref ?? ""), project?.id);
  if (!entity) {
    return errorResult(noEntityMessage(toolArguments));
  }

  const response = await context.callApi("POST", `/api/entities/${entity.id}/upload-links`, {
    setPortrait: toolArguments.set_portrait === true,
  });
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't make an upload link."));
  }

  const uploadLink = response.responseBody as UploadLink;
  const validUntil = new Date(uploadLink.expiresAt).toISOString();
  let portraitNote = "";
  if (toolArguments.set_portrait) {
    portraitNote = " (the last image uploaded becomes the portrait)";
  }

  return textResult(
    [
      `Upload link for ${entity.name}'s gallery, valid until ${validUntil}${portraitNote}:`,
      "",
      `curl -sS -F file=@"/path/to/image.png" ${uploadLink.url}`,
      "",
      "Repeat -F file=@... for several files in one request, or run it again with other files until it expires. The response lists what was saved.",
    ].join("\n"),
  );
}

/**
 * "512 B" under a kilobyte, otherwise whole kilobytes, even for big files: "38 KB", "2048 KB".
 * (The entity markdown uses its own formatFileSize, which switches to MB.)
 */
function formatSizeInBytesOrKilobytes(sizeInBytes: number) {
  if (sizeInBytes < 1024) {
    return `${sizeInBytes} B`;
  }
  return `${Math.round(sizeInBytes / 1024)} KB`;
}

async function uploadImage(
  context: McpContext,
  renderer: Renderer,
  toolArguments: ToolArguments,
  project: ProjectSummary | undefined,
) {
  const entity = renderer.resolve(String(toolArguments.ref ?? ""), project?.id);
  if (!entity) {
    return errorResult(noEntityMessage(toolArguments));
  }

  const imageResult = await readImage(toolArguments);
  if ("error" in imageResult) {
    return errorResult(imageResult.error);
  }

  const uploadForm = new FormData();
  uploadForm.append("file", imageResult.file);
  const response = await context.callApi("POST", `/api/entities/${entity.id}/media`, uploadForm);
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't upload it."));
  }

  const upload = response.responseBody as UploadResponse;
  const uploadedMedia = upload.media[0];
  if (!uploadedMedia) {
    return errorResult("Couldn't upload it.");
  }

  let isCover = upload.coverId === uploadedMedia.id;
  if (toolArguments.set_portrait && !isCover) {
    const setCoverResponse = await context.callApi("PATCH", `/api/entities/${entity.id}`, {
      coverId: uploadedMedia.id,
    });
    if (!setCoverResponse.ok) {
      const reason = apiErrorOr(setCoverResponse.responseBody, "unknown error");
      return errorResult(
        `Uploaded ${uploadedMedia.filename}, but couldn't make it the portrait: ${reason}`,
      );
    }
    isCover = true;
  }

  let portraitNote = "";
  if (isCover) {
    portraitNote = " as the portrait";
  }
  return textResult(
    `Added ${uploadedMedia.filename} (${uploadedMedia.mime}, ${formatSizeInBytesOrKilobytes(uploadedMedia.size)}) to ${entity.name}'s gallery${portraitNote}. Media id \`${uploadedMedia.id}\`.`,
  );
}

// ---------- delete_entity ----------

async function deleteEntity(
  context: McpContext,
  renderer: Renderer,
  toolArguments: ToolArguments,
  project: ProjectSummary | undefined,
) {
  const entity = renderer.resolve(String(toolArguments.ref ?? ""), project?.id);
  if (!entity) {
    return errorResult(`No entity matches "${String(toolArguments.ref)}".`);
  }

  const response = await context.callApi("DELETE", `/api/entities/${entity.id}`);
  if (!response.ok) {
    return errorResult(apiErrorOr(response.responseBody, "Couldn't delete it."));
  }
  return textResult(`Deleted ${entity.name}.`);
}
