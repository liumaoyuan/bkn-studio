/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { ObjectInstanceMutation } from "./object-instance";

export type { ObjectInstanceMutation } from "./object-instance";

export type ObjectInstanceEditorTarget =
  | { mode: "create"; objectTypeId: string; defaults?: Readonly<Record<string, unknown>> }
  | {
      mode: "edit";
      objectTypeId: string;
      original: Readonly<Record<string, unknown>>;
      label?: string;
      allowDelete?: boolean;
    }
  | {
      mode: "delete";
      objectTypeId: string;
      original: Readonly<Record<string, unknown>>;
      label?: string;
    };

export type ObjectInstanceEditorProps = {
  networkId: string;
  branch?: string;
  /** A null target closes the dialog. Supply object property names and the original full key. */
  target: ObjectInstanceEditorTarget | null;
  onClose: () => void;
  onSaved: (result: ObjectInstanceMutation) => void;
};
