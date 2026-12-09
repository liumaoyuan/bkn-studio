/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { getResultPathOptionsFromToolApiSpec } from "./tool-result-paths";

function valuesOf(apiSpec: unknown): string[] {
  return getResultPathOptionsFromToolApiSpec(apiSpec).map((option) => option.value);
}

describe("getResultPathOptionsFromToolApiSpec", () => {
  it("suggests the function execution envelope and business result fields", () => {
    const apiSpec = {
      responses: [
        {
          content: {
            "application/json": {
              schema: {
                properties: {
                  metrics: {
                    properties: { duration_ms: { type: "number" } },
                    type: "object",
                  },
                  result: {
                    properties: {
                      duration_minutes: {
                        description: "持续时间总分钟数",
                        type: "number",
                      },
                      duration_seconds: {
                        description: "持续时间总秒数",
                        type: "number",
                      },
                    },
                    type: "object",
                  },
                  stderr: { type: "string" },
                  stdout: { type: "string" },
                },
                type: "object",
              },
            },
          },
          status_code: "200",
        },
      ],
    };

    expect(valuesOf(apiSpec)).toEqual([
      "$.result",
      "$.result.duration_minutes",
      "$.result.duration_seconds",
      "$.metrics",
      "$.metrics.duration_ms",
      "$.stderr",
      "$.stdout",
    ]);

    const seconds = getResultPathOptionsFromToolApiSpec(apiSpec).find(
      (option) => option.value === "$.result.duration_seconds",
    );
    expect(seconds?.description).toBe("持续时间总秒数");
    expect(seconds?.type).toBe("number");
  });

  it("recurses into nested objects but stops at arrays", () => {
    const apiSpec = {
      responses: [
        {
          content: {
            "application/json": {
              schema: {
                properties: {
                  items: {
                    items: {
                      properties: { id: { type: "string" } },
                      type: "object",
                    },
                    type: "array",
                  },
                  meta: {
                    properties: { page: { properties: { size: { type: "number" } } } },
                    type: "object",
                  },
                },
                type: "object",
              },
            },
          },
          status_code: "200",
        },
      ],
    };

    expect(valuesOf(apiSpec)).toEqual(["$.items", "$.meta", "$.meta.page", "$.meta.page.size"]);
  });

  it("resolves a $ref response schema against components", () => {
    const apiSpec = {
      components: {
        schemas: {
          Envelope: {
            properties: {
              data: {
                properties: { temperature: { type: "number" } },
                type: "object",
              },
            },
            type: "object",
          },
        },
      },
      responses: [
        {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/Envelope" },
            },
          },
          status_code: "200",
        },
      ],
    };

    expect(valuesOf(apiSpec)).toEqual(["$.data", "$.data.temperature"]);
  });

  it("falls back to another 2xx response when 200 is absent", () => {
    const apiSpec = {
      responses: [
        {
          content: {
            "application/json": { schema: { properties: { id: { type: "string" } } } },
          },
          status_code: "201",
        },
      ],
    };

    expect(valuesOf(apiSpec)).toEqual(["$.id"]);
  });

  it("accepts a status-code map of responses", () => {
    const apiSpec = {
      responses: {
        "200": {
          content: {
            "application/json": { schema: { properties: { data: { type: "object" } } } },
          },
        },
        "404": {
          content: {
            "application/json": { schema: { properties: { code: { type: "string" } } } },
          },
        },
      },
    };

    expect(valuesOf(apiSpec)).toEqual(["$.data"]);
  });

  it("uses bracket notation for keys that are not identifiers", () => {
    const apiSpec = {
      responses: [
        {
          content: {
            "application/json": {
              schema: { properties: { "total.count": { type: "number" } } },
            },
          },
          status_code: "200",
        },
      ],
    };

    expect(valuesOf(apiSpec)).toEqual(["$['total.count']"]);
  });

  it("returns no suggestions when the response schema is missing", () => {
    expect(valuesOf(undefined)).toEqual([]);
    expect(valuesOf({})).toEqual([]);
    expect(valuesOf({ responses: [] })).toEqual([]);
    expect(valuesOf({ responses: [{ status_code: "200" }] })).toEqual([]);
    expect(
      valuesOf({ responses: [{ content: { "application/json": {} }, status_code: "200" }] }),
    ).toEqual([]);
  });

  it("ignores error responses", () => {
    const apiSpec = {
      responses: [
        {
          content: {
            "application/json": { schema: { properties: { code: { type: "string" } } } },
          },
          status_code: "400",
        },
      ],
    };

    expect(valuesOf(apiSpec)).toEqual([]);
  });
});
