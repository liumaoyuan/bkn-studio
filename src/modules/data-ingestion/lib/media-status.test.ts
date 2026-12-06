/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { mediaRuntimeStatus, mediaStatusColor } from "./media-status";

describe("mediaRuntimeStatus", () => {
  it("reads nested video quality metadata and generated preview state", () => {
    const status = mediaRuntimeStatus({
      id: "run-1",
      dataset_id: "dataset-1",
      source_id: null,
      template_code: "media_standard",
      status: "success",
      original_name: "clip.mov",
      file_type: "video",
      media_type: "video/quicktime",
      source_object: "clip.mov",
      file_size: 100,
      fingerprint: "abc",
      fetched_count: 1,
      inserted_count: 1,
      updated_count: 0,
      duplicate_count: 0,
      error_count: 0,
      incremental_cursor_before: "",
      incremental_cursor_after: "",
      error_message: "",
      started_at: null,
      finished_at: null,
      created_at: "2026-12-06T00:00:00Z",
      stages: [],
      quality_metadata: {
        metadata: {
          validation_status: "valid",
          metadata_status: "success",
          preview_status: "transcoded",
          transcode_status: "success",
          browser_preview_supported: false,
          width: 1920,
          height: 1080,
          duration_seconds: 12.5,
          codec: "h264",
          format: "mov,mp4",
        },
      },
    });

    expect(status.validationStatus).toBe("valid");
    expect(status.previewStatus).toBe("transcoded");
    expect(status.browserPreviewSupported).toBe(false);
    expect(status.width).toBe(1920);
    expect(mediaStatusColor(status.transcodeStatus)).toBe("green");
  });

  it("makes failed validation visibly unsafe", () => {
    expect(mediaStatusColor("failed")).toBe("red");
  });
});
