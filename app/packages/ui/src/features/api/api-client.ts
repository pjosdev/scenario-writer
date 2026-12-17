// Every API call the UI makes, typed. Requests go through the Platform, so the same client works
// with cookies (web) and bearer tokens (desktop).
import type {
  ApiErrorBody,
  ApiToken,
  CreatedApiToken,
  DeleteMediaResult,
  Entity,
  EntityStatus,
  EntitySummary,
  Media,
  Project,
  ReplaceEntityResult,
  UploadMediaResult,
  User,
} from "@workspace/shared/api-types";
import type { EntityTypeDefinition, EntityTypeKey, Field } from "@workspace/shared/model";
import type { ShortcutLetters } from "@workspace/shared/shortcuts";

import type { ApiRequestOptions, Platform } from "../platform/platform.ts";

/** A request that came back with an error status. `message` is the server's own wording when it sent one. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type NewEntityInput = {
  /** Optional: the client can choose the id, so a chip can point at an entity before it's saved. */
  id?: string;
  projectId: string;
  type: EntityTypeKey;
  name?: string;
  fields?: Field[];
  body?: unknown;
  status?: EntityStatus;
};

export type EntityChanges = {
  name?: string;
  fields?: Field[];
  body?: unknown;
  status?: EntityStatus;
  coverId?: string | null;
};

export type TypeChanges = Partial<
  Pick<EntityTypeDefinition, "label" | "plural" | "icon" | "color" | "fields">
>;

type ApiClientOptions = {
  platform: Platform;
  /** Called when any request comes back 401, so the app can show the sign-in screen. */
  onUnauthorized: () => void;
};

export type ApiClient = ReturnType<typeof createApiClient>;

export function createApiClient({ platform, onUnauthorized }: ApiClientOptions) {
  async function requestJson<ResponseBody>(
    path: string,
    options: ApiRequestOptions = {},
  ): Promise<ResponseBody> {
    const response = await platform.requestApi(path, options);
    if (response.status === 401) {
      onUnauthorized();
    }
    if (!response.ok) {
      const errorMessage = await readErrorMessage(response);
      throw new ApiError(response.status, errorMessage);
    }
    return (await response.json()) as ResponseBody;
  }

  return {
    auth: {
      /** The signed-in user, or null when nobody is signed in. */
      async currentUser(): Promise<User | null> {
        const response = await platform.requestApi("/api/auth/me");
        if (response.status === 401) {
          return null;
        }
        if (!response.ok) {
          throw new ApiError(response.status, await readErrorMessage(response));
        }
        return (await response.json()) as User;
      },
    },

    shortcuts: {
      /** The letters the signed-in person chose for their shortcuts. */
      get: () => requestJson<{ letters: ShortcutLetters }>("/api/me/shortcuts"),
      save: (letters: ShortcutLetters) =>
        requestJson<{ letters: ShortcutLetters }>("/api/me/shortcuts", {
          method: "PUT",
          jsonBody: { letters },
        }),
    },

    tokens: {
      list: () => requestJson<ApiToken[]>("/api/tokens"),
      create: (name: string, canWrite: boolean) =>
        requestJson<CreatedApiToken>("/api/tokens", {
          method: "POST",
          jsonBody: { name, canWrite },
        }),
      revoke: (tokenId: string) =>
        requestJson<{ ok: true }>(`/api/tokens/${tokenId}`, { method: "DELETE" }),
    },

    projects: {
      list: () => requestJson<Project[]>("/api/projects"),
      create: (name: string) =>
        requestJson<Project>("/api/projects", { method: "POST", jsonBody: { name } }),
      rename: (projectId: string, name: string) =>
        requestJson<Project>(`/api/projects/${projectId}`, {
          method: "PATCH",
          jsonBody: { name },
        }),
      delete: (projectId: string) =>
        requestJson<{ ok: true }>(`/api/projects/${projectId}`, { method: "DELETE" }),
    },

    types: {
      list: (projectId: string) =>
        requestJson<EntityTypeDefinition[]>(`/api/projects/${projectId}/types`),
      create: (projectId: string, changes: TypeChanges) =>
        requestJson<EntityTypeDefinition>(`/api/projects/${projectId}/types`, {
          method: "POST",
          jsonBody: changes,
        }),
      update: (projectId: string, typeKey: string, changes: TypeChanges) =>
        requestJson<EntityTypeDefinition>(`/api/projects/${projectId}/types/${typeKey}`, {
          method: "PATCH",
          jsonBody: changes,
        }),
      reorder: (projectId: string, typeKeysInOrder: string[]) =>
        requestJson<EntityTypeDefinition[]>(`/api/projects/${projectId}/types/order`, {
          method: "PUT",
          jsonBody: { keys: typeKeysInOrder },
        }),
      delete: (projectId: string, typeKey: string) =>
        requestJson<{ ok: true }>(`/api/projects/${projectId}/types/${typeKey}`, {
          method: "DELETE",
        }),
    },

    entities: {
      listInProject: (projectId: string) => {
        const query = new URLSearchParams({ project: projectId });
        return requestJson<EntitySummary[]>(`/api/entities?${query.toString()}`);
      },
      get: (entityId: string) => requestJson<Entity>(`/api/entities/${entityId}`),
      create: (input: NewEntityInput) =>
        requestJson<Entity>("/api/entities", { method: "POST", jsonBody: input }),
      update: (entityId: string, changes: EntityChanges) =>
        requestJson<Entity>(`/api/entities/${entityId}`, { method: "PATCH", jsonBody: changes }),
      delete: (entityId: string) =>
        requestJson<{ ok: true }>(`/api/entities/${entityId}`, { method: "DELETE" }),
      /** Delete an entity and move every link to it onto a new entity with this name and type. */
      replace: (entityId: string, replacement: { name: string; type: EntityTypeKey }) =>
        requestJson<ReplaceEntityResult>(`/api/entities/${entityId}/replace`, {
          method: "POST",
          jsonBody: replacement,
        }),
    },

    media: {
      listForEntity: (entityId: string) => requestJson<Media[]>(`/api/entities/${entityId}/media`),
      upload: (entityId: string, files: File[]) => {
        const formBody = new FormData();
        for (const file of files) {
          formBody.append("file", file);
        }
        return requestJson<UploadMediaResult>(`/api/entities/${entityId}/media`, {
          method: "POST",
          formBody,
        });
      },
      delete: (mediaId: string) =>
        requestJson<DeleteMediaResult>(`/api/media/${mediaId}`, { method: "DELETE" }),
    },
  };
}

/** The `error` from a JSON error body, or the status line when there isn't one. */
async function readErrorMessage(response: Response) {
  const fallbackMessage = `Request failed (${response.status})`;
  try {
    const errorBody = (await response.json()) as ApiErrorBody;
    return errorBody.error ?? fallbackMessage;
  } catch {
    return fallbackMessage;
  }
}
