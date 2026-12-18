/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import i18n from "@/app/locales/i18n";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";

import { OntologyGraphEditor } from "./OntologyGraphEditor";

const ir: CopilotIr = {
  networkId: "kn_graph",
  networkName: "设备运维知识网络",
  objectTypes: [
    {
      id: "device",
      name: "设备",
      properties: [
        { name: "device_id", displayName: "设备编号", type: "string" },
        { name: "device_name", displayName: "设备名称", type: "string" },
      ],
      evidence: [{ source: "设备运维数据包.xlsx", quote: "设备台账" }],
    },
    {
      id: "component",
      name: "部件",
      properties: [{ name: "component_id", displayName: "部件编号", type: "string" }],
    },
  ],
  relations: [
    { id: "device_has_component", name: "包含部件", source: "device", target: "component" },
  ],
};

/** antd 会在两个汉字的按钮文案中间插入空格（保 存 / 删 除），统一用宽松正则匹配。 */
function spaced(text: string): RegExp {
  return new RegExp(Array.from(text).join("\\s*"));
}

function menuItem(label: string): HTMLElement {
  const button = Array.from(document.querySelectorAll('[class*="menu_"] button')).find((item) =>
    spaced(label).test(item.textContent ?? ""),
  );
  if (!button) {
    throw new Error(`context menu item not found: ${label}`);
  }
  return button as HTMLElement;
}

function nodeByName(name: string): Element {
  const groups = Array.from(document.querySelectorAll("[data-graph-node]"));
  const found = groups.find((group) => group.querySelector("title")?.textContent === name);
  if (!found) {
    throw new Error(`graph node not found: ${name}`);
  }
  return found;
}

function setup() {
  const onChange = vi.fn();
  const onLayoutChange = vi.fn();
  const onEditProperties = vi.fn();
  render(
    <OntologyGraphEditor
      ir={ir}
      onChange={onChange}
      onEditProperties={onEditProperties}
      onLayoutChange={onLayoutChange}
    />,
  );
  return { onChange, onLayoutChange, onEditProperties };
}

describe("OntologyGraphEditor", () => {
  it("renders object types and relations on the canvas", () => {
    setup();

    expect(screen.getByTestId("ontology-graph-editor")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-graph-node]")).toHaveLength(2);
    expect(document.querySelectorAll("[data-graph-edge]")).toHaveLength(1);
    expect(screen.getByText(i18n.t("knowledgeNetwork.copilotGraphEditHint"))).toBeInTheDocument();
  });

  it("renders different colors for object types", () => {
    setup();
    const fills = Array.from(document.querySelectorAll("[data-graph-node]")).map((group) =>
      group.querySelector("circle")?.getAttribute("fill"),
    );

    expect(new Set(fills).size).toBe(2);
    expect(fills.every((fill) => fill?.includes("-p"))).toBe(true);
  });

  it("pans the canvas by dragging the background", () => {
    setup();
    const svg = screen.getByTestId("ontology-graph-editor");
    const group = svg.querySelector("g");
    expect(group?.getAttribute("transform")).toBe("translate(0 0) scale(1)");

    fireEvent.pointerDown(svg, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(svg, { clientX: 160, clientY: 140, pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });

    expect(group?.getAttribute("transform")).toBe("translate(60 40) scale(1)");
  });

  it("renames an object on double click", () => {
    const { onChange } = setup();

    fireEvent.doubleClick(nodeByName("设备"));
    const input = screen.getByDisplayValue("设备");
    fireEvent.change(input, { target: { value: "设备类" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as CopilotIr;
    expect(next.objectTypes[0].name).toBe("设备类");
  });

  it("deletes an object and its relations from the context menu", () => {
    const { onChange } = setup();

    fireEvent.contextMenu(nodeByName("部件"));
    fireEvent.click(menuItem(i18n.t("knowledgeNetwork.copilotGraphDelete")));

    const next = onChange.mock.calls[0][0] as CopilotIr;
    expect(next.objectTypes).toHaveLength(1);
    expect(next.relations).toHaveLength(0);
  });

  it("edits a relation after clicking its edge", () => {
    const { onChange } = setup();

    const edge = document.querySelector("[data-graph-edge]");
    expect(edge).not.toBeNull();
    fireEvent.click(edge as Element);
    const nameInput = screen.getByDisplayValue("包含部件");
    fireEvent.change(nameInput, { target: { value: "组成" } });
    fireEvent.click(
      screen.getByRole("button", { name: spaced(i18n.t("knowledgeNetwork.copilotSave")) }),
    );

    const next = onChange.mock.calls[0][0] as CopilotIr;
    expect(next.relations[0].name).toBe("组成");
  });

  it("creates a relation through the link mode", () => {
    const { onChange } = setup();

    fireEvent.contextMenu(nodeByName("设备"));
    fireEvent.click(menuItem(i18n.t("knowledgeNetwork.copilotGraphLink")));
    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotGraphLinkHint", { name: "设备" })),
    ).toBeInTheDocument();

    fireEvent.pointerDown(nodeByName("部件"));
    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotGraphRelationName")),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotGraphRelationCreate"),
      })[0],
    );

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as CopilotIr;
    expect(next.relations).toHaveLength(2);
    expect(next.relations[1].source).toBe("device");
    expect(next.relations[1].target).toBe("component");
  });
});
