// Media: files in an entity's gallery, stored in R2. Uploads from the app, upload links for agents,
// and serving files back (with Range support for video and audio seeking).
import {
  describeBatchTooLarge,
  findUploadProblem,
  MAX_UPLOAD_BATCH_BYTES,
} from "@workspace/shared/upload-limits";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { findEntityMembership, findAccessibleMedia } from "../access";
import type { Db } from "../db";
import { getDb } from "../db";
import type { ApiApp, ApiContext } from "../hono-types";
import {
  currentUserId,
  isImage,
  notFound,
  readJsonBodyOrEmpty,
  requestOrigin,
} from "../http-helpers";
import { touchProject } from "../project-helpers";
import { entities, media, uploadLinks, type Media } from "../schema";
import { randomToken, sha256Hex } from "../tokens";

// A multipart body is a little bigger than the files in it (boundaries and headers).
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const MAX_FILENAME_LENGTH = 255;
const UPLOAD_LINK_MINUTES = 15;
const MILLISECONDS_PER_MINUTE = 60_000;
const FILE_EXTENSION_PATTERN = /\.[A-Za-z0-9]{1,10}$/;

/** ".png" from "Portrait.PNG", or "" if the name has no extension. */
function fileExtension(filename: string) {
  const extensionMatch = filename.match(FILE_EXTENSION_PATTERN);
  if (!extensionMatch) {
    return "";
  }
  return extensionMatch[0].toLowerCase();
}

function storedFilename(originalName: string) {
  const shortenedName = originalName.slice(0, MAX_FILENAME_LENGTH);
  if (shortenedName === "") {
    return "untitled";
  }
  return shortenedName;
}

async function readFormDataOrNull(context: ApiContext) {
  try {
    return await context.req.formData();
  } catch {
    return null;
  }
}

/**
 * Which new upload becomes the cover (the portrait shown in the header and chips). With
 * `shouldUseLastImageAsCover`, the last image uploaded. Otherwise the first image, but only if the
 * entity has no cover yet.
 */
function chooseNewCover(
  createdRows: Media[],
  shouldUseLastImageAsCover: boolean,
  currentCoverId: string | null,
) {
  if (shouldUseLastImageAsCover) {
    for (let rowIndex = createdRows.length - 1; rowIndex >= 0; rowIndex -= 1) {
      const row = createdRows[rowIndex];
      if (row && isImage(row.mime)) {
        return row;
      }
    }
    return undefined;
  }
  if (currentCoverId) {
    return undefined;
  }
  return createdRows.find((row) => isImage(row.mime));
}

/** The gallery row for one uploaded file, including the name it will have in R2. */
function newMediaRow(entityId: string, file: File): Media {
  const mediaId = crypto.randomUUID();
  let mime = file.type;
  if (mime === "") {
    mime = "application/octet-stream";
  }
  return {
    id: mediaId,
    entityId,
    filename: storedFilename(file.name),
    mime,
    size: file.size,
    storedAs: `${mediaId}${fileExtension(file.name)}`,
    createdAt: new Date(),
  };
}

/** Delete files from R2 after a failed upload. If even that fails they're unreachable: no row points at them. */
async function deleteStoredFiles(bucket: R2Bucket, storedAsNames: string[]) {
  if (storedAsNames.length === 0) {
    return;
  }
  try {
    await bucket.delete(storedAsNames);
  } catch {
    // Nothing more to do. The leftover files are invisible in the app.
  }
}

type NewUpload = {
  entityId: string;
  files: File[];
  /** One row per file, in the same order. */
  rows: Media[];
  /** Set when this upload becomes the entity's cover. */
  newCoverId: string | undefined;
};

/**
 * Save all of an upload's files, or none of them.
 * R2 and the database can't share one transaction, so it goes in two steps: every file is written to
 * R2, then every row (and the new cover) is added in a single database batch, which is atomic.
 * If anything fails, the files already written to R2 are deleted, so the gallery gets no half-saved set.
 */
async function saveAllOrNothing(context: ApiContext, db: Db, upload: NewUpload) {
  const writtenStoredAsNames: string[] = [];
  try {
    for (const [fileIndex, file] of upload.files.entries()) {
      const row = upload.rows[fileIndex];
      if (!row) {
        throw new Error("every file needs a row");
      }
      await context.env.MEDIA.put(row.storedAs, file, { httpMetadata: { contentType: row.mime } });
      writtenStoredAsNames.push(row.storedAs);
    }

    const statements: BatchItem<"sqlite">[] = upload.rows.map((row) =>
      db.insert(media).values(row),
    );
    if (upload.newCoverId) {
      const setCover = db
        .update(entities)
        .set({ coverId: upload.newCoverId })
        .where(eq(entities.id, upload.entityId));
      statements.push(setCover);
    }
    const [firstStatement, ...otherStatements] = statements;
    if (firstStatement) {
      await db.batch([firstStatement, ...otherStatements]);
    }
  } catch (error) {
    await deleteStoredFiles(context.env.MEDIA, writtenStoredAsNames);
    throw error;
  }
}

type StoreUploadsOptions = { shouldUseLastImageAsCover: boolean };

/**
 * Save the request's `file` parts to an entity's gallery, all or none (see `saveAllOrNothing`).
 * `shouldUseLastImageAsCover` makes the last image uploaded the cover.
 */
async function storeUploads(
  context: ApiContext,
  db: Db,
  entityId: string,
  options: StoreUploadsOptions = { shouldUseLastImageAsCover: false },
) {
  const entity = await db
    .select({ coverId: entities.coverId, projectId: entities.projectId })
    .from(entities)
    .where(eq(entities.id, entityId))
    .get();
  if (!entity) {
    return notFound(context);
  }

  // Refuse an oversized body before reading it: reading it is what costs the memory.
  const declaredBodyBytes = Number(context.req.header("content-length"));
  const isBodyTooLargeToRead =
    declaredBodyBytes > MAX_UPLOAD_BATCH_BYTES + MULTIPART_OVERHEAD_BYTES;
  if (isBodyTooLargeToRead) {
    return context.json({ error: describeBatchTooLarge(declaredBodyBytes) }, 413);
  }

  const form = await readFormDataOrNull(context);
  if (!form) {
    return context.json({ error: "send multipart/form-data with a `file` part" }, 400);
  }
  const files = form.getAll("file").filter((part): part is File => part instanceof File);
  if (files.length === 0) {
    return context.json({ error: "no files" }, 400);
  }
  const uploadProblem = findUploadProblem(files);
  if (uploadProblem) {
    return context.json({ error: uploadProblem }, 413);
  }

  const rows = files.map((file) => newMediaRow(entityId, file));
  // The first image becomes the cover automatically.
  const newCover = chooseNewCover(rows, options.shouldUseLastImageAsCover, entity.coverId);
  try {
    await saveAllOrNothing(context, db, { entityId, files, rows, newCoverId: newCover?.id });
  } catch (error) {
    console.error("upload failed, nothing was saved", error);
    return context.json({ error: "Upload failed, so nothing was saved. Try again." }, 500);
  }

  await touchProject(db, entity.projectId);
  const coverId = newCover?.id ?? entity.coverId;
  return context.json({ media: rows, coverId }, 201);
}

/** If the cover went away, fall back to the oldest remaining image (or none). */
async function repairCover(db: Db, entityId: string) {
  const entity = await db
    .select({ coverId: entities.coverId })
    .from(entities)
    .where(eq(entities.id, entityId))
    .get();
  if (!entity) {
    return null;
  }

  if (entity.coverId) {
    const coverMediaRow = await db
      .select({ id: media.id })
      .from(media)
      .where(eq(media.id, entity.coverId))
      .get();
    if (coverMediaRow) {
      return entity.coverId;
    }
  }

  const remainingMedia = await db
    .select()
    .from(media)
    .where(eq(media.entityId, entityId))
    .orderBy(asc(media.createdAt))
    .all();
  const firstImage = remainingMedia.find((row) => isImage(row.mime));
  const coverId = firstImage?.id ?? null;
  await db.update(entities).set({ coverId }).where(eq(entities.id, entityId));
  return coverId;
}

type R2Range = { offset?: number; length?: number; suffix?: number };

/** First and last byte of a range R2 served, for the Content-Range header. */
function rangeBounds(range: R2Range, totalSize: number) {
  let start = range.offset ?? 0;
  if (range.suffix !== undefined) {
    start = totalSize - range.suffix;
  }
  let end = totalSize - 1;
  if (range.length !== undefined && range.suffix === undefined) {
    end = start + range.length - 1;
  }
  return { start, end };
}

export function registerMediaRoutes(app: ApiApp) {
  app.get("/api/entities/:id/media", async (context) => {
    const db = getDb(context.env);
    const entityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), entityId);
    if (!membership) {
      return notFound(context);
    }
    const mediaRows = await db
      .select()
      .from(media)
      .where(eq(media.entityId, entityId))
      .orderBy(asc(media.createdAt))
      .all();
    return context.json(mediaRows);
  });

  // multipart/form-data with one or more `file` parts.
  app.post("/api/entities/:id/media", async (context) => {
    const db = getDb(context.env);
    const entityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), entityId);
    if (!membership) {
      return notFound(context);
    }
    return storeUploads(context, db, entityId);
  });

  // An upload address for this entity, for agents that can't send file bytes through MCP.
  app.post("/api/entities/:id/upload-links", async (context) => {
    const db = getDb(context.env);
    const entityId = context.req.param("id");
    const membership = await findEntityMembership(db, currentUserId(context), entityId);
    if (!membership) {
      return notFound(context);
    }

    const requestBody = (await readJsonBodyOrEmpty(context)) as { setPortrait?: unknown };
    const token = randomToken();
    const nowMilliseconds = Date.now();
    const expiresAt = new Date(nowMilliseconds + UPLOAD_LINK_MINUTES * MILLISECONDS_PER_MINUTE);

    // Expired links are useless; clear them out whenever a new one is made.
    await db.delete(uploadLinks).where(sql`${uploadLinks.expiresAt} < ${nowMilliseconds}`);
    await db.insert(uploadLinks).values({
      tokenHash: await sha256Hex(token),
      entityId,
      userId: currentUserId(context),
      shouldUseLastImageAsCover: requestBody.setPortrait === true,
      expiresAt,
      createdAt: new Date(nowMilliseconds),
    });
    return context.json({ url: `${requestOrigin(context)}/api/upload/${token}`, expiresAt }, 201);
  });

  // Upload with a link: `curl -F file=@picture.png <url>`. Still checks the creator can reach the entity.
  app.post("/api/upload/:token", async (context) => {
    const db = getDb(context.env);
    const tokenHash = await sha256Hex(context.req.param("token"));
    const uploadLink = await db
      .select()
      .from(uploadLinks)
      .where(and(eq(uploadLinks.tokenHash, tokenHash), gt(uploadLinks.expiresAt, new Date())))
      .get();
    if (!uploadLink) {
      return context.json(
        {
          error: "This upload link is invalid or expired. Ask for a new one (create_upload_link).",
        },
        404,
      );
    }
    const membership = await findEntityMembership(db, uploadLink.userId, uploadLink.entityId);
    if (!membership) {
      return notFound(context);
    }
    return storeUploads(context, db, uploadLink.entityId, {
      shouldUseLastImageAsCover: uploadLink.shouldUseLastImageAsCover,
    });
  });

  app.get("/api/media/:id", async (context) => {
    const mediaRow = await findAccessibleMedia(
      getDb(context.env),
      currentUserId(context),
      context.req.param("id"),
    );
    if (!mediaRow) {
      return notFound(context);
    }

    // Passing the request headers lets R2 handle Range (video/audio seeking) and If-None-Match.
    const requestHeaders = context.req.raw.headers;
    const storedObject = await context.env.MEDIA.get(mediaRow.storedAs, {
      range: requestHeaders,
      onlyIf: requestHeaders,
    });
    if (!storedObject) {
      return context.json({ error: "file missing" }, 404);
    }

    const headers = new Headers({
      "Content-Type": mediaRow.mime,
      "Cache-Control": "private, no-store",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(mediaRow.filename)}`,
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
      ETag: storedObject.httpEtag,
    });
    // Uploaded SVG/HTML opened directly can't run script on our origin. PDFs are exempt:
    // Chrome's viewer refuses to render in a sandbox.
    if (mediaRow.mime !== "application/pdf") {
      headers.set("Content-Security-Policy", "sandbox");
    }

    // No body means the ETag matched (If-None-Match): the browser's copy is current.
    const hasBody = "body" in storedObject;
    if (!hasBody) {
      return new Response(null, { status: 304, headers });
    }

    const servedRange = storedObject.range as R2Range | undefined;
    if (servedRange && context.req.header("Range")) {
      const { start, end } = rangeBounds(servedRange, storedObject.size);
      headers.set("Content-Range", `bytes ${start}-${end}/${storedObject.size}`);
      headers.set("Content-Length", String(end - start + 1));
      return new Response(storedObject.body, { status: 206, headers });
    }

    headers.set("Content-Length", String(storedObject.size));
    return new Response(storedObject.body, { headers });
  });

  app.delete("/api/media/:id", async (context) => {
    const db = getDb(context.env);
    const mediaRow = await findAccessibleMedia(db, currentUserId(context), context.req.param("id"));
    if (!mediaRow) {
      return notFound(context);
    }
    await db.delete(media).where(eq(media.id, mediaRow.id));
    await context.env.MEDIA.delete(mediaRow.storedAs);
    return context.json({ ok: true, coverId: await repairCover(db, mediaRow.entityId) });
  });
}
