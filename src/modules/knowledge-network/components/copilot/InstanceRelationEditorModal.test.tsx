/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";
import type {
  InstanceGraphEdge,
  InstanceGraphNode,
  InstanceGraphRelationStat,
} from "@/modules/knowledge-network/services/instance-graph.service";

import { InstanceRelationEditorModal } from "./InstanceRelationEditorModal";

const updateMock = vi.hoisted(() => vi.fn());
const restoreMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/instance-relations.service", () => ({
  updateInstanceRelation: updateMock,
  restoreInstanceRelation: restoreMock,
}));

const nodes: InstanceGraphNode[] = [
  {
    id: "officer-1",
    label: "军官一",
    objectTypeId: "officer",
    objectTypeName: "军官",
    row: {},
  },
  {
    id: "organization-1",
    label: "组织一",
    objectTypeId: "organization",
    objectTypeName: "组织",
    row: {},
  },
  {
    id: "organization-2",
    label: "组织二",
    objectTypeId: "organization",
    objectTypeName: "组织",
    row: {},
  },
];

const relations: InstanceGraphRelationStat[] = [
  {
    id: "rel_officer_serves_org",
    name: "任职于",
    sourceObjectTypeId: "officer",
    sourceObjectTypeName: "军官",
    targetObjectTypeId: "organization",
    targetObjectTypeName: "组织",
    loaded: true,
    edges: 1,
    droppedKeys: 0,
  },
  {
    id: "rel_officer_commands_org",
    name: "指挥",
    sourceObjectTypeId: "officer",
    sourceObjectTypeName: "军官",
    targetObjectTypeId: "organization",
    targetObjectTypeName: "组织",
    loaded: true,
    edges: 0,
    droppedKeys: 0,
  },
];

const edge: InstanceGraphEdge = {
  id: "manual:rel-1",
  name: "任职于",
  relationTypeId: "rel_officer_serves_org",
  source: "officer-1",
  target: "organization-1",
  manual: true,
  properties: { source: "recognized" },
  validFrom: "2020-01-01T00:00:00.000Z",
  validTo: null,
  manualEdited: false,
};

describe("InstanceRelationEditorModal", () => {
  it("saves the complete manually corrected relation", async () => {
    updateMock.mockResolvedValue({});
    const onSaved = vi.fn();
    render(
      <InstanceRelationEditorModal
        edge={edge}
        networkId="navy"
        nodes={nodes}
        relations={relations}
        onClose={() => undefined}
        onSaved={onSaved}
      />,
    );

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "关系类型" }));
    fireEvent.click(await screen.findByText("指挥"));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "目标实例" }));
    fireEvent.click(await screen.findByText("组织二"));
    fireEvent.change(screen.getByLabelText("有效期开始"), {
      target: { value: "2021-02-03" },
    });
    fireEvent.change(screen.getByLabelText("有效期结束"), {
      target: { value: "2025-06-07" },
    });
    fireEvent.change(screen.getByLabelText("关系属性 JSON"), {
      target: { value: '{"note":"人工修正"}' },
    });
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("navy", "rel-1", {
        relationTypeId: "rel_officer_commands_org",
        sourceTypeId: "officer",
        sourceInstanceId: "officer-1",
        targetTypeId: "organization",
        targetInstanceId: "organization-2",
        validFrom: "2021-02-03",
        validTo: "2025-06-07",
        properties: { note: "人工修正" },
      });
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it("restores the latest recognized relation values", async () => {
    restoreMock.mockResolvedValue({});
    const onSaved = vi.fn();
    render(
      <InstanceRelationEditorModal
        edge={{ ...edge, manualEdited: true, sourceValues: { note: "原值" } }}
        networkId="navy"
        nodes={nodes}
        relations={relations}
        onClose={() => undefined}
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "恢复识别原值" }));

    await waitFor(() => expect(restoreMock).toHaveBeenCalledWith("navy", "rel-1"));
    expect(onSaved).toHaveBeenCalled();
  });
});
