import { describe, expect, it } from "vitest";

import { findUploadProblem, MAX_UPLOAD_BATCH_BYTES, MAX_UPLOAD_FILE_BYTES } from "./upload-limits";

const BYTES_PER_MEGABYTE = 1024 * 1024;

describe("findUploadProblem", () => {
  it("accepts a set that is within both limits", () => {
    const files = [
      { name: "one.png", size: 20 * BYTES_PER_MEGABYTE },
      { name: "two.png", size: 20 * BYTES_PER_MEGABYTE },
    ];
    expect(findUploadProblem(files)).toBeNull();
  });

  it("accepts a set that adds up to exactly the limit", () => {
    const files = [
      { name: "one.png", size: MAX_UPLOAD_FILE_BYTES },
      { name: "two.png", size: MAX_UPLOAD_BATCH_BYTES - MAX_UPLOAD_FILE_BYTES },
    ];
    expect(findUploadProblem(files)).toBeNull();
  });

  it("refuses the whole set when the total is over, even if every file is fine on its own", () => {
    const files = [
      { name: "one.png", size: 40 * BYTES_PER_MEGABYTE },
      { name: "two.png", size: 40 * BYTES_PER_MEGABYTE },
      { name: "three.png", size: 40 * BYTES_PER_MEGABYTE },
    ];
    const problem = findUploadProblem(files);
    expect(problem).toContain("120.0 MB");
    expect(problem).toContain("Nothing was uploaded");
  });

  it("names the file that is too big", () => {
    const files = [
      { name: "small.png", size: 1 },
      { name: "huge.mov", size: MAX_UPLOAD_FILE_BYTES + 1 },
    ];
    expect(findUploadProblem(files)).toContain("huge.mov");
  });

  it("has no cap on how many files there are", () => {
    const manyTinyFiles = Array.from({ length: 500 }, (_unusedItem, index) => ({
      name: `image-${index}.png`,
      size: 1000,
    }));
    expect(findUploadProblem(manyTinyFiles)).toBeNull();
  });
});
