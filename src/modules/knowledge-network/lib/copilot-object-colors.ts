/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { OG_PALETTE } from "@/modules/knowledge-network/components/copilot/ontology-graph.palette";
import type {
  CopilotIr,
  CopilotIrObjectType,
} from "@/modules/knowledge-network/services/ontology-copilot.service";

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function hslToHex(hue: number, saturation: number, lightness: number) {
  const sat = saturation / 100;
  const light = lightness / 100;
  const chroma = (1 - Math.abs(2 * light - 1)) * sat;
  const segment = hue / 60;
  const second = chroma * (1 - Math.abs((segment % 2) - 1));
  const [red, green, blue] =
    segment < 1
      ? [chroma, second, 0]
      : segment < 2
        ? [second, chroma, 0]
        : segment < 3
          ? [0, chroma, second]
          : segment < 4
            ? [0, second, chroma]
            : segment < 5
              ? [second, 0, chroma]
              : [chroma, 0, second];
  const offset = light - chroma / 2;
  return `#${[red, green, blue]
    .map((value) =>
      Math.round((value + offset) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function copilotObjectColorForIndex(index: number) {
  if (index < OG_PALETTE.length) {
    return OG_PALETTE[index].dot;
  }
  return hslToHex((index * 137.508) % 360, 68, 48);
}

function normalizeObjectColors(objectTypes: CopilotIrObjectType[]): CopilotIrObjectType[] {
  const used = new Set<string>();
  let changed = false;
  const next = objectTypes.map((object, index) => {
    const current = object.color?.trim();
    if (current && HEX_COLOR.test(current) && !used.has(current.toLowerCase())) {
      used.add(current.toLowerCase());
      return object;
    }
    let colorIndex = index;
    let color = copilotObjectColorForIndex(colorIndex);
    while (used.has(color.toLowerCase())) {
      colorIndex += 1;
      color = copilotObjectColorForIndex(colorIndex);
    }
    used.add(color.toLowerCase());
    changed = true;
    return { ...object, color };
  });
  return changed ? next : objectTypes;
}

/** 为智能构建对象补齐稳定且互不重复的颜色；已有合法颜色保持不变。 */
export function normalizeCopilotObjectColors(ir: CopilotIr): CopilotIr {
  const objectTypes = normalizeObjectColors(ir.objectTypes);
  return objectTypes === ir.objectTypes ? ir : { ...ir, objectTypes };
}
