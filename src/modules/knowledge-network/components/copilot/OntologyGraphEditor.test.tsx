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

function setupCompact() {
  const onChange = vi.fn();
  const onLayoutChange = vi.fn();
  const onEditProperties = vi.fn();
  render(
    <OntologyGraphEditor
      compact
      ir={ir}
      onChange={onChange}
      onEditProperties={onEditProperties}
      onLayoutChange={onLayoutChange}
    />,
  );
  return { onChange, onLayoutChange, onEditProperties };
}

function zoomOutCompact() {
  const button = screen.getByRole("button", {
    name: i18n.t("knowledgeNetwork.copilotGraphZoomOut"),
  });
  fireEvent.click(button);
  fireEvent.click(button);
  const transform = screen
    .getByTestId("ontology-graph-editor")
    .querySelector("g")
    ?.getAttribute("transform");
  const match = /^translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)$/.exec(transform ?? "");
  if (!match) {
    throw new Error(`unexpected graph transform: ${transform}`);
  }
  return {
    pan: { x: Number(match[1]), y: Number(match[2]) },
    scale: Number(match[3]),
  };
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

  it("keeps the compact preview clear after selecting an object", () => {
    setupCompact();
    const node = nodeByName("设备");
    const svg = screen.getByTestId("ontology-graph-editor");

    fireEvent.pointerDown(node, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.click(node);

    expect(screen.queryByText("device_id")).not.toBeInTheDocument();
  });

  it("defers pointer capture until a node drag has actually started", () => {
    setupCompact();
    const node = nodeByName("设备");
    const svg = screen.getByTestId("ontology-graph-editor");
    const setPointerCapture = vi.fn();
    Object.defineProperty(svg, "setPointerCapture", {
      configurable: true,
      value: setPointerCapture,
    });

    fireEvent.pointerDown(node, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    expect(setPointerCapture).not.toHaveBeenCalled();

    fireEvent.pointerMove(svg, { button: 0, clientX: 110, clientY: 100, pointerId: 1 });
    expect(setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("does not capture a simple click on a relation edge", () => {
    setupCompact();
    const edge = document.querySelector("[data-graph-edge] rect") as Element;
    const svg = screen.getByTestId("ontology-graph-editor");
    const setPointerCapture = vi.fn();
    Object.defineProperty(svg, "setPointerCapture", {
      configurable: true,
      value: setPointerCapture,
    });

    fireEvent.pointerDown(edge, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    expect(setPointerCapture).not.toHaveBeenCalled();
  });

  it("does not start node interaction from a right-button pointer down", () => {
    setupCompact();
    const node = nodeByName("设备");
    const svg = screen.getByTestId("ontology-graph-editor");
    const setPointerCapture = vi.fn();
    Object.defineProperty(svg, "setPointerCapture", {
      configurable: true,
      value: setPointerCapture,
    });

    fireEvent.pointerDown(node, { button: 2, clientX: 100, clientY: 100, pointerId: 1 });

    expect(setPointerCapture).not.toHaveBeenCalled();
    fireEvent.contextMenu(node);
    expect(menuItem(i18n.t("knowledgeNetwork.copilotGraphDelete"))).toBeInTheDocument();
  });

  it("keeps the context menu inside the compact preview bounds", () => {
    render(<OntologyGraphEditor compact height={520} ir={ir} onChange={vi.fn()} width={400} />);

    fireEvent.contextMenu(nodeByName("设备"), { clientX: 390, clientY: 100 });
    const menu = document.querySelector('[class*="menu_"]') as HTMLElement;

    expect(menu).toBeInTheDocument();
    expect(parseFloat(menu.style.left)).toBeLessThanOrEqual(240);
  });

  it("keeps a dragged node under the pointer when the graph is zoomed out", () => {
    setupCompact();
    const svg = screen.getByTestId("ontology-graph-editor");
    const { scale } = zoomOutCompact();
    const node = nodeByName("设备");
    const before = Number(node.querySelector("circle")?.getAttribute("cx"));

    fireEvent.pointerDown(node, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(svg, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(svg, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });

    const after = Number(node.querySelector("circle")?.getAttribute("cx"));
    expect(after - before).toBeCloseTo(100 / scale, 5);
  });

  it("lets a right-side node reach the visible right edge while zoomed out", () => {
    render(<OntologyGraphEditor compact height={620} ir={ir} onChange={vi.fn()} width={400} />);
    const svg = screen.getByTestId("ontology-graph-editor");
    const { pan, scale } = zoomOutCompact();
    const nodes = Array.from(document.querySelectorAll("[data-graph-node]"));
    const rightmost = nodes.reduce((best, node) => {
      const cx = Number(node.querySelector("circle")?.getAttribute("cx"));
      const bestCx = Number(best.querySelector("circle")?.getAttribute("cx"));
      return cx > bestCx ? node : best;
    });
    const circle = rightmost.querySelector("circle") as Element;
    const before = {
      x: Number(circle.getAttribute("cx")),
      y: Number(circle.getAttribute("cy")),
    };
    const radius = Number(circle.getAttribute("r"));

    fireEvent.pointerDown(rightmost, {
      button: 0,
      clientX: pan.x + before.x * scale,
      clientY: pan.y + before.y * scale,
      pointerId: 1,
    });
    fireEvent.pointerMove(svg, {
      button: 0,
      clientX: 800,
      clientY: pan.y + before.y * scale,
      pointerId: 1,
    });
    fireEvent.pointerUp(svg, {
      button: 0,
      clientX: 800,
      clientY: pan.y + before.y * scale,
      pointerId: 1,
    });

    const after = Number(circle.getAttribute("cx"));
    const expectedMax = (400 - pan.x) / scale - (radius + 6);
    expect(after).toBeCloseTo(expectedMax, 5);
  });

  it("fits moved nodes back into view when resetting a zoomed view", () => {
    render(
      <OntologyGraphEditor
        compact
        height={620}
        ir={ir}
        layout={{
          component: { x: 100, y: 300 },
          device: { x: 460, y: 300 },
        }}
        onChange={vi.fn()}
        width={400}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotGraphZoomReset"),
      }),
    );

    const transform = screen
      .getByTestId("ontology-graph-editor")
      .querySelector("g")
      ?.getAttribute("transform");
    const match = /^translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)$/.exec(transform ?? "");
    expect(match).not.toBeNull();
    const panX = Number(match?.[1]);
    const scale = Number(match?.[3]);
    const device = nodeByName("设备");
    const circle = device.querySelector("circle") as Element;
    const screenRight =
      panX + (Number(circle.getAttribute("cx")) + Number(circle.getAttribute("r"))) * scale;

    expect(screenRight).toBeLessThanOrEqual(400);
  });

  it("hit-tests a relation handle in graph coordinates when zoomed out", () => {
    setupCompact();
    const svg = screen.getByTestId("ontology-graph-editor");
    const { pan, scale } = zoomOutCompact();
    const source = nodeByName("设备");
    const target = nodeByName("部件");
    const handle = source.querySelector("[data-graph-handle]") as Element;
    const sourceGraph = {
      x: Number(handle.getAttribute("cx")),
      y: Number(handle.getAttribute("cy")),
    };
    const targetCircle = target.querySelector("circle") as Element;
    const targetGraph = {
      x: Number(targetCircle.getAttribute("cx")),
      y: Number(targetCircle.getAttribute("cy")),
    };
    const sourceClient = {
      x: pan.x + sourceGraph.x * scale,
      y: pan.y + sourceGraph.y * scale,
    };
    const targetClient = {
      x: pan.x + targetGraph.x * scale,
      y: pan.y + targetGraph.y * scale,
    };

    fireEvent.pointerDown(handle, {
      button: 0,
      clientX: sourceClient.x,
      clientY: sourceClient.y,
      pointerId: 1,
    });
    fireEvent.pointerMove(svg, {
      button: 0,
      clientX: targetClient.x,
      clientY: targetClient.y,
      pointerId: 1,
    });
    fireEvent.pointerUp(svg, {
      button: 0,
      clientX: targetClient.x,
      clientY: targetClient.y,
      pointerId: 1,
    });

    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotGraphRelationName")),
    ).toBeInTheDocument();
  });

  it("places the rename input at the zoomed node position", () => {
    setupCompact();
    const { pan, scale } = zoomOutCompact();
    const node = nodeByName("设备");
    const position = {
      x: Number(node.querySelector("circle")?.getAttribute("cx")),
      y: Number(node.querySelector("circle")?.getAttribute("cy")),
    };

    fireEvent.doubleClick(node);
    const input = screen.getByDisplayValue("设备");

    expect(input.style.left).toBe(`${pan.x + position.x * scale}px`);
    expect(input.style.top).toBe(`${pan.y + position.y * scale}px`);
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
