/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Typography } from "antd";

import {
  compactRecordPreview,
  fullRecordPreview,
} from "@/modules/data-ingestion/lib/record-preview";

const { Text } = Typography;
const RECORD_PAYLOAD_TOOLTIP_LIMIT = 1500;

interface EllipsisCodeCellProps {
  copyable?: boolean;
  value?: string | null;
}

export function EllipsisCodeCell({ copyable = false, value }: EllipsisCodeCellProps) {
  const text = value || "-";
  return (
    <Text
      code
      copyable={copyable}
      ellipsis={{ tooltip: text }}
      style={{
        display: "block",
        maxWidth: "100%",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </Text>
  );
}

interface RecordPayloadCellProps {
  value: unknown;
}

export function RecordPayloadCell({ value }: RecordPayloadCellProps) {
  const preview = compactRecordPreview(value ?? {});
  const completeText = fullRecordPreview(value ?? {});
  const fullText =
    completeText.length > RECORD_PAYLOAD_TOOLTIP_LIMIT
      ? `${completeText.slice(0, RECORD_PAYLOAD_TOOLTIP_LIMIT)}…`
      : completeText;
  return (
    <Text
      code
      ellipsis={{ tooltip: fullText }}
      style={{
        display: "block",
        maxWidth: "100%",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {preview}
    </Text>
  );
}
