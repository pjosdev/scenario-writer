// list_projects, get_index, get_entity and search: answered from a snapshot of the token owner's data.
import type { Renderer } from "../render";
import { errorResult, textResult, type ToolArguments, type ToolResult } from "./mcp-context";

const DEFAULT_SEARCH_LIMIT = 20;
const MAX_SEARCH_LIMIT = 50;

/** Runs a read tool. Returns null if `toolName` isn't one. */
export function runReadTool(
  renderer: Renderer,
  toolName: unknown,
  toolArguments: ToolArguments = {},
): ToolResult | null {
  // An unknown project is an error, not "search everything".
  let projectId: string | undefined;
  if (toolArguments.project) {
    const project = renderer.findProject(String(toolArguments.project));
    if (!project) {
      return errorResult(
        `No project matches "${String(toolArguments.project)}". Use list_projects.`,
      );
    }
    projectId = project.id;
  }

  switch (toolName) {
    case "list_projects":
      return textResult(renderer.projectList());

    case "get_index":
      return getIndex(renderer, toolArguments, projectId);

    case "get_entity":
      return getEntity(renderer, toolArguments, projectId);

    case "search":
      return search(renderer, toolArguments, projectId);

    default:
      return null;
  }
}

function getIndex(renderer: Renderer, toolArguments: ToolArguments, projectId: string | undefined) {
  let typeKey: string | undefined;
  if (typeof toolArguments.type === "string" && toolArguments.type !== "") {
    typeKey = toolArguments.type;
  }
  return textResult(renderer.indexMarkdown({ type: typeKey, projectId }));
}

function getEntity(
  renderer: Renderer,
  toolArguments: ToolArguments,
  projectId: string | undefined,
) {
  const entity = renderer.resolve(String(toolArguments.ref ?? ""), projectId);
  if (!entity) {
    return errorResult(
      `No entity matches "${String(toolArguments.ref)}". Use get_index or search.`,
    );
  }
  return textResult(renderer.entityMarkdown(entity));
}

function search(renderer: Renderer, toolArguments: ToolArguments, projectId: string | undefined) {
  let limit = Number(toolArguments.limit);
  if (!limit) {
    limit = DEFAULT_SEARCH_LIMIT;
  }
  limit = Math.min(MAX_SEARCH_LIMIT, limit);

  const hits = renderer.search(String(toolArguments.query ?? ""), limit, projectId);
  if (hits.length === 0) {
    return textResult(`No matches for "${String(toolArguments.query)}".`);
  }

  const hitLines = hits.map((hit) => {
    const summaryLine = renderer.summaryLine(hit.entity);
    if (!hit.snippet) {
      return summaryLine;
    }
    return `${summaryLine}\n  ${hit.snippet}`;
  });
  return textResult(hitLines.join("\n"));
}
