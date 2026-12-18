// How much one upload may carry. The app checks these before it sends anything, and the server
// checks the same numbers before it stores anything, so a drop that is too big is refused as a whole.

const BYTES_PER_MEGABYTE = 1024 * 1024;

export const MAX_UPLOAD_FILE_BYTES = 50 * BYTES_PER_MEGABYTE;

// Workers holds the whole multipart body in memory (128MB), so one upload has to stay well under that.
export const MAX_UPLOAD_BATCH_BYTES = 100 * BYTES_PER_MEGABYTE;

type UploadCandidate = { name: string; size: number };

function describeMegabytes(byteCount: number) {
  const megabytes = byteCount / BYTES_PER_MEGABYTE;
  return `${megabytes.toFixed(1)} MB`;
}

/** The message for a drop whose files add up to too much. Used by the app and the server. */
export function describeBatchTooLarge(totalBytes: number) {
  const limit = describeMegabytes(MAX_UPLOAD_BATCH_BYTES);
  return `These files add up to ${describeMegabytes(totalBytes)}, over the ${limit} limit for one upload. Nothing was uploaded.`;
}

/**
 * Why this set of files can't be uploaded, or null if it can.
 * The answer is for the whole set: if one file is too big or the total is, none of them go up.
 */
export function findUploadProblem(files: UploadCandidate[]): string | null {
  const oversizedFile = files.find((file) => file.size > MAX_UPLOAD_FILE_BYTES);
  if (oversizedFile) {
    const fileLimit = describeMegabytes(MAX_UPLOAD_FILE_BYTES);
    return `${oversizedFile.name} is ${describeMegabytes(oversizedFile.size)}, over the ${fileLimit} limit for one file. Nothing was uploaded.`;
  }

  let totalBytes = 0;
  for (const file of files) {
    totalBytes += file.size;
  }
  if (totalBytes > MAX_UPLOAD_BATCH_BYTES) {
    return describeBatchTooLarge(totalBytes);
  }
  return null;
}
