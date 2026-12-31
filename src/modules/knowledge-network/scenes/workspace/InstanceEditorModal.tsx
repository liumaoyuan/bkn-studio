/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ObjectInstanceEditorModal } from "../ObjectInstanceEditorModal";
import type { InstanceGraphNode } from "../../services/instance-graph.service";
import { WorkspaceRelationEditor } from "./WorkspaceRelationEditor";

type EditorState =
  | { mode: "create"; objectTypeId: string; objectTypeName: string }
  | { mode: "edit"; node: InstanceGraphNode };

type Props = {
  networkId: string;
  state: EditorState | null;
  relation: { relationTypeId: string; node: InstanceGraphNode; reverse?: boolean } | null;
  nodes?: InstanceGraphNode[];
  onClose: () => void;
  onSaved: () => void;
};

export function InstanceEditorModal(props: Props) {
  const { state, relation, networkId } = props;
  if (!state && !relation) return null;

  if (state && !relation) {
    const target =
      state.mode === "create"
        ? {
            mode: "create" as const,
            objectTypeId: state.objectTypeId,
          }
        : {
            mode: "edit" as const,
            objectTypeId: state.node.objectTypeId,
            original: state.node.row,
            label: state.node.label,
            allowDelete: true,
          };
    return (
      <ObjectInstanceEditorModal
        key={
          state.mode === "create"
            ? `create:${state.objectTypeId}`
            : `edit:${state.node.objectTypeId}:${state.node.id}`
        }
        networkId={networkId}
        target={target}
        onClose={props.onClose}
        onSaved={() => props.onSaved()}
      />
    );
  }

  if (!relation) return null;
  return (
    <WorkspaceRelationEditor
      key={JSON.stringify([networkId, relation.relationTypeId, relation.node.id, relation.reverse])}
      networkId={networkId}
      nodes={props.nodes}
      relation={relation}
      onClose={props.onClose}
      onSaved={props.onSaved}
    />
  );
}
