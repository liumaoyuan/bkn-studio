/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { unzipSync } from "fflate";

const MAX_ARCHIVE_FILES = 500;
const MAX_ARCHIVE_FILE_BYTES = 128 * 1024 * 1024;
const MAX_ARCHIVE_TOTAL_BYTES = 256 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 500;

const IGNORED_FILES = new Set([".DS_Store", "Thumbs.db"]);
const TABULAR_SUFFIXES = new Set([
  ".csv",
  ".xlsx",
  ".xlsm",
  ".xml",
  ".json",
  ".jsonl",
  ".ndjson",
  ".yaml",
  ".yml",
  ".tsv",
]);
const DOCUMENT_SUFFIXES = new Set([".pdf", ".docx", ".txt", ".md"]);
const MEDIA_SUFFIXES = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
  ".gif",
  ".mp4",
  ".mov",
  ".avi",
  ".mkv",
  ".webm",
]);

type UniformZipErrorCode =
  | "empty"
  | "unsafe_path"
  | "nested_archive"
  | "unsupported_type"
  | "mixed_types"
  | "too_many_files"
  | "file_too_large"
  | "archive_too_large"
  | "compression_ratio";

export class UniformZipError extends Error {
  readonly code: UniformZipErrorCode;
  readonly detail: string;

  constructor(code: UniformZipErrorCode, detail = "") {
    super(code);
    this.name = "UniformZipError";
    this.code = code;
    this.detail = detail;
  }
}

function extension(name: string) {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index).toLowerCase() : "";
}

function contentType(name: string) {
  return (
    (
      {
        ".csv": "text/csv",
        ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
        ".xml": "application/xml",
        ".json": "application/json",
        ".jsonl": "application/x-ndjson",
        ".ndjson": "application/x-ndjson",
        ".yaml": "application/yaml",
        ".yml": "application/yaml",
        ".tsv": "text/tab-separated-values",
        ".pdf": "application/pdf",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".txt": "text/plain",
        ".md": "text/markdown",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".bmp": "image/bmp",
        ".tif": "image/tiff",
        ".tiff": "image/tiff",
        ".gif": "image/gif",
        ".mp4": "video/mp4",
        ".mov": "video/quicktime",
        ".avi": "video/x-msvideo",
        ".mkv": "video/x-matroska",
        ".webm": "video/webm",
      } as Record<string, string>
    )[extension(name)] || "application/octet-stream"
  );
}

function dataGroup(name: string) {
  const suffix = extension(name);
  if (TABULAR_SUFFIXES.has(suffix)) {
    return "tabular_group";
  }
  if (DOCUMENT_SUFFIXES.has(suffix)) {
    return "document_group";
  }
  if (MEDIA_SUFFIXES.has(suffix)) {
    return "media_group";
  }
  return "";
}

function safePath(rawName: string) {
  const normalized = rawName.replaceAll("\\", "/").trim();
  if (
    !normalized ||
    normalized.startsWith("/") ||
    normalized.includes(":") ||
    normalized.split("/").some((part) => !part || part === "..")
  ) {
    throw new UniformZipError("unsafe_path", rawName);
  }
  return normalized;
}

function flattenedFilename(path: string) {
  return path.split("/").filter(Boolean).join("_");
}

export function isZipFile(file: File) {
  return (
    file.name.toLowerCase().endsWith(".zip") ||
    file.type === "application/zip" ||
    file.type === "application/x-zip-compressed"
  );
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Unable to read the ZIP file"));
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(file);
  });
}

export function expandUniformZipBytes(
  content: Uint8Array,
  options: { lastModified?: number } = {},
): File[] {
  const archive = unzipSync(content);
  const entries = Object.entries(archive)
    .filter(([rawPath]) => !rawPath.endsWith("/"))
    .map(([rawPath, bytes]) => {
      const path = safePath(rawPath);
      return { path, bytes };
    })
    .filter(({ path }) => {
      const parts = path.split("/");
      return parts[0] !== "__MACOSX" && !IGNORED_FILES.has(parts.at(-1) || "");
    });

  if (!entries.length) {
    throw new UniformZipError("empty");
  }
  if (entries.length > MAX_ARCHIVE_FILES) {
    throw new UniformZipError("too_many_files", String(MAX_ARCHIVE_FILES));
  }

  const groups = new Set<string>();
  let totalBytes = 0;
  const expanded: File[] = [];
  for (const entry of entries) {
    if (extension(entry.path) === ".zip") {
      throw new UniformZipError("nested_archive", entry.path);
    }
    const group = dataGroup(entry.path);
    if (!group) {
      throw new UniformZipError("unsupported_type", entry.path);
    }
    groups.add(group);
    if (groups.size > 1) {
      throw new UniformZipError("mixed_types");
    }
    if (entry.bytes.byteLength > MAX_ARCHIVE_FILE_BYTES) {
      throw new UniformZipError("file_too_large", entry.path);
    }
    totalBytes += entry.bytes.byteLength;
    if (totalBytes > MAX_ARCHIVE_TOTAL_BYTES) {
      throw new UniformZipError("archive_too_large", String(MAX_ARCHIVE_TOTAL_BYTES));
    }
    const filename = flattenedFilename(entry.path);
    const fileBuffer = new ArrayBuffer(entry.bytes.byteLength);
    new Uint8Array(fileBuffer).set(entry.bytes);
    expanded.push(
      new File([fileBuffer], filename, {
        type: contentType(entry.path),
        lastModified: options.lastModified,
      }),
    );
  }
  if (
    content.byteLength > 0 &&
    totalBytes / Math.max(1, content.byteLength) > MAX_COMPRESSION_RATIO
  ) {
    throw new UniformZipError("compression_ratio");
  }
  return expanded.sort((left, right) => left.name.localeCompare(right.name));
}

export async function expandUniformZip(file: File): Promise<File[]> {
  return expandUniformZipBytes(await readFileBytes(file), {
    lastModified: file.lastModified,
  });
}
