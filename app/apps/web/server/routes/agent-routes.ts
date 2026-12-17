// The read-only agent API: markdown and JSON views of the token owner's projects.
// Writes go through /mcp.
import { handleFor } from "@workspace/shared/model";

import { rendererForRequest } from "../agent-renderer";
import type { ApiApp, ApiContext } from "../hono-types";
import { markdownResponse } from "../http-helpers";
import { AGENT_GUIDE, type Renderer } from "../render";

const DEFAULT_SEARCH_LIMIT = 20;
const MAX_SEARCH_LIMIT = 50;

type ProjectFilter = { projectId: string | undefined; isUnknownProject: boolean };

/**
 * ?project= (id or name). No ?project= means all projects (projectId undefined). A ?project= that
 * matches no project is an error for the caller to report, not "search everything".
 */
function projectFilterFromQuery(context: ApiContext, renderer: Renderer): ProjectFilter {
  const projectRef = context.req.query("project");
  if (!projectRef) {
    return { projectId: undefined, isUnknownProject: false };
  }
  const project = renderer.findProject(projectRef);
  if (!project) {
    return { projectId: undefined, isUnknownProject: true };
  }
  return { projectId: project.id, isUnknownProject: false };
}

function unknownProject(context: ApiContext) {
  return context.json({ error: "unknown project" }, 404);
}

/** ?limit=, defaulting to 20 and capped at 50. */
function searchLimitFrom(rawLimit: string | undefined) {
  const requestedLimit = Number(rawLimit);
  if (!requestedLimit) {
    return DEFAULT_SEARCH_LIMIT;
  }
  return Math.min(MAX_SEARCH_LIMIT, requestedLimit);
}

const AGENT_API_DESCRIPTION = {
  guide: AGENT_GUIDE,
  auth: "Authorization: Bearer <agent token from the app>",
  endpoints: {
    "GET /api/agent/projects": "JSON list of projects (id, name, counts)",
    "GET /api/agent/index.md?project=&type=":
      "entities grouped by project and type, with handle, status, links and fields",
    "GET /api/agent/entities?project=":
      "JSON list (id, project, type, name, handle, file, status, fields)",
    "GET /api/agent/entities/:ref?project=":
      "markdown for one entity; ref = id, @handle or basename",
    "GET /api/agent/search?q=&project=": "JSON matches with snippets",
    "GET /api/media/:id": "a media file",
    "POST /mcp":
      "the same tools over MCP (list_projects, get_index, get_entity, search; write tokens also get create_project, save_type, create_entity, update_entity, delete_entity, upload_image)",
  },
};

export function registerAgentRoutes(app: ApiApp) {
  app.get("/api/agent", (context) => context.json(AGENT_API_DESCRIPTION));

  app.get("/api/agent/projects", async (context) => {
    const renderer = await rendererForRequest(context);
    const projectList = renderer.projects().map((project) => {
      const projectTypes = renderer.typesOf(project.id);
      const projectEntities = renderer.entitiesInProject(project.id);
      const countsByType = projectTypes.map((typeDefinition) => {
        const entitiesOfType = projectEntities.filter(
          (entity) => entity.type === typeDefinition.key,
        );
        return [typeDefinition.key, entitiesOfType.length];
      });
      return {
        id: project.id,
        name: project.name,
        updatedAt: project.updatedAt,
        types: projectTypes.map((typeDefinition) => ({
          key: typeDefinition.key,
          label: typeDefinition.label,
          plural: typeDefinition.plural,
        })),
        counts: Object.fromEntries(countsByType),
      };
    });
    return context.json(projectList);
  });

  app.get("/api/agent/index.md", async (context) => {
    const renderer = await rendererForRequest(context);
    const { projectId, isUnknownProject } = projectFilterFromQuery(context, renderer);
    if (isUnknownProject) {
      return unknownProject(context);
    }
    // An empty ?type= means no type filter, the same as leaving it out.
    const typeQuery = context.req.query("type");
    let typeFilter: string | undefined;
    if (typeQuery) {
      typeFilter = typeQuery;
    }
    return markdownResponse(context, renderer.indexMarkdown({ type: typeFilter, projectId }));
  });

  app.get("/api/agent/entities", async (context) => {
    const renderer = await rendererForRequest(context);
    const { projectId, isUnknownProject } = projectFilterFromQuery(context, renderer);
    if (isUnknownProject) {
      return unknownProject(context);
    }

    const allEntities = [...renderer.entityById.values()];
    const visibleEntities = allEntities.filter((entity) => {
      if (!projectId) {
        return true;
      }
      return entity.projectId === projectId;
    });
    const entityList = visibleEntities.map((entity) => {
      const filledFields = entity.fields.filter((field) => field.key);
      const fieldValues = filledFields.map((field) => [field.key, renderer.fieldValue(field)]);
      return {
        id: entity.id,
        project: renderer.projectName(entity),
        projectId: entity.projectId,
        type: entity.type,
        name: entity.name,
        handle: `@${handleFor(entity.name)}`,
        file: renderer.basenameById.get(entity.id),
        status: entity.status,
        fields: Object.fromEntries(fieldValues),
      };
    });
    return context.json(entityList);
  });

  app.get("/api/agent/entities/:ref", async (context) => {
    const renderer = await rendererForRequest(context);
    const { projectId, isUnknownProject } = projectFilterFromQuery(context, renderer);
    if (isUnknownProject) {
      return unknownProject(context);
    }
    const entityRef = decodeURIComponent(context.req.param("ref"));
    const entity = renderer.resolve(entityRef, projectId);
    if (!entity) {
      return context.json({ error: "no entity matches that ref" }, 404);
    }
    return markdownResponse(context, renderer.entityMarkdown(entity));
  });

  app.get("/api/agent/search", async (context) => {
    const renderer = await rendererForRequest(context);
    const { projectId, isUnknownProject } = projectFilterFromQuery(context, renderer);
    if (isUnknownProject) {
      return unknownProject(context);
    }
    const query = context.req.query("q") ?? "";
    const limit = searchLimitFrom(context.req.query("limit"));
    const matches = renderer.search(query, limit, projectId).map(({ entity, snippet }) => ({
      id: entity.id,
      project: renderer.projectName(entity),
      type: entity.type,
      name: entity.name,
      handle: `@${handleFor(entity.name)}`,
      snippet,
    }));
    return context.json(matches);
  });
}
