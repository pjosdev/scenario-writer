// Small helpers shared by the API route modules.
import type { ApiContext } from "./hono-types";

/** D1 allows 100 bound parameters per statement; stay safely under it. */
export const D1_MAX_PARAMS = 90;

export function isImage(mime: string) {
  return mime.startsWith("image/");
}

/** Split a list into chunks of at most `chunkSize` items. */
export function splitIntoChunks<Item>(items: Item[], chunkSize: number): Item[][] {
  const chunks: Item[][] = [];
  for (let startIndex = 0; startIndex < items.length; startIndex += chunkSize) {
    chunks.push(items.slice(startIndex, startIndex + chunkSize));
  }
  return chunks;
}

/** Anything the user can't reach is a 404, so nobody can tell it exists. */
export function notFound(context: ApiContext) {
  return context.json({ error: "not found" }, 404);
}

export function currentUserId(context: ApiContext) {
  return context.get("identity").user.id;
}

/** "https://writer.pjos.dev", or whatever host the request came in on. */
export function requestOrigin(context: ApiContext) {
  return new URL(context.req.url).origin;
}

export function markdownResponse(context: ApiContext, markdown: string) {
  return context.body(markdown, 200, { "Content-Type": "text/markdown; charset=utf-8" });
}

/** The request's JSON body, or {} if it has no body or the body isn't valid JSON. */
export async function readJsonBodyOrEmpty(context: ApiContext): Promise<unknown> {
  try {
    return await context.req.json();
  } catch {
    return {};
  }
}
