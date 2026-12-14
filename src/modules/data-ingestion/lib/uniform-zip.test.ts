/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { expandUniformZipBytes, isZipFile } from "@/modules/data-ingestion/lib/uniform-zip";

function expectUniformZipError(action: () => unknown, code: string) {
  try {
    action();
    throw new Error("Expected a UniformZipError");
  } catch (error) {
    expect(error).toMatchObject({ code });
  }
}

function zipBytes(base64: string) {
  return new Uint8Array(Buffer.from(base64, "base64"));
}

describe("uniform ZIP expansion", () => {
  it("expands one tabular archive into individual files", () => {
    const content = zipBytes(
      "UEsDBBQAAAAIAHN5jF3UVLnuDgAAAAwAAAALAAAAYmF0Y2gvYS5jc3bLTNHJS8xN5TLUSeQCAFBLAwQUAAAACABzeYxd9kd7ZhUAAAATAAAADAAAAGJhdGNoL2IueGxzeMvLL9FN1C1KTczRLc8vyk7Kz88GAFBLAQIUABQAAAAIAHN5jF3UVLnuDgAAAAwAAAALAAAAAAAAAAAAAACAAQAAAABiYXRjaC9hLmNzdlBLAQIUABQAAAAIAHN5jF32R3tmFQAAABMAAAAMAAAAAAAAAAAAAACAATcAAABiYXRjaC9iLnhsc3hQSwUGAAAAAAIAAgBzAAAAdgAAAAAA",
    );

    const expanded = expandUniformZipBytes(content);

    expect(expanded.map((item) => item.name)).toEqual(["batch_a.csv", "batch_b.xlsx"]);
    expect(expanded[0].type).toBe("text/csv");
  });

  it("rejects archives that mix data groups", () => {
    const content = zipBytes(
      "UEsDBBQAAAAIAHN5jF3UVLnuDgAAAAwAAAAKAAAAbm90aWNlLmNzdstM0clLzE3lMtRJ5AIAUEsDBBQAAAAIAHN5jF3SY0iIBQAAAAMAAAAJAAAAZnJhbWUucG5nMzQyBgBQSwECFAAUAAAACABzeYxd1FS57g4AAAAMAAAACgAAAAAAAAAAAAAAgAEAAAAAbm90aWNlLmNzdlBLAQIUABQAAAAIAHN5jF3SY0iIBQAAAAMAAAAJAAAAAAAAAAAAAACAATYAAABmcmFtZS5wbmdQSwUGAAAAAAIAAgBvAAAAYgAAAAAA",
    );

    expectUniformZipError(() => expandUniformZipBytes(content), "mixed_types");
  });

  it("rejects unsafe paths and nested archives", () => {
    const unsafe = zipBytes(
      "UEsDBBQAAAAIAHN5jF0P6VvNBwAAAAUAAAANAAAALi4vZXNjYXBlLmNzdstM4TLkAgBQSwECFAAUAAAACABzeYxdD+lbzQcAAAAFAAAADQAAAAAAAAAAAAAAgAEAAAAALi4vZXNjYXBlLmNzdlBLBQYAAAAAAQABADsAAAAyAAAAAAA=",
    );
    expectUniformZipError(() => expandUniformZipBytes(unsafe), "unsafe_path");

    const nested = zipBytes(
      "UEsDBBQAAAAIAHN5jF3SY0iIBQAAAAMAAAAJAAAAaW5uZXIuemlwMzQyBgBQSwECFAAUAAAACABzeYxd0mNIiAUAAAADAAAACQAAAAAAAAAAAAAAgAEAAAAAaW5uZXIuemlwUEsFBgAAAAABAAEANwAAACwAAAAAAA==",
    );
    expectUniformZipError(() => expandUniformZipBytes(nested), "nested_archive");
  });

  it("recognizes ZIP files by suffix or media type", () => {
    expect(isZipFile(new File(["x"], "data.zip", { type: "application/octet-stream" }))).toBe(true);
    expect(isZipFile(new File(["x"], "data.bin", { type: "application/zip" }))).toBe(true);
  });
});
