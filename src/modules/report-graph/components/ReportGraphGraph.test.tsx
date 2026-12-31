/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";
import { ReportGraphGraph } from "@/modules/report-graph/components/ReportGraphGraph";
import { DEFAULT_TEMPORAL_CONTEXT } from "@/modules/report-graph/scenes/temporal";

describe("ReportGraphGraph", () => {
  it("selects a relation from its wide hit target or label", () => {
    const onEdgeSelect = vi.fn();
    const { container } = render(
      <ReportGraphGraph
        edges={[
          {
            id: "edge-clickable",
            source: "entity-1",
            target: "entity-2",
            label: "驻泊",
            predicate_id: "predicate-1",
            assertion_id: "assertion-1",
            event_id: null,
            kind: "direct",
            occurred_at: null,
            valid_from: "2026-01-01T00:00:00.000Z",
            valid_to: "2026-01-02T00:00:00.000Z",
            modality: "actual",
            confidence: 0.95,
            status: "published",
          },
        ]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "A舰",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-2",
            kind: "entity",
            label: "左营港",
            entity_type: "Facility",
            status: "active",
            confidence: 0.95,
          },
        ]}
        onEdgeSelect={onEdgeSelect}
        rootEntityId=""
      />,
    );
    const edge = container.querySelector('g[data-edge-id="edge-clickable"]');
    expect(edge).not.toBeNull();
    fireEvent.click(edge as Element);
    expect(onEdgeSelect).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("驻泊"));
    expect(onEdgeSelect).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(edge as Element, { key: "Enter" });
    expect(onEdgeSelect).toHaveBeenCalledTimes(3);
    expect(edge?.querySelector("path")).not.toBeNull();
  });

  it("shows manually added isolated nodes without exposing extracted orphans", () => {
    render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "manual-node",
            kind: "entity",
            label: "新建无人艇",
            entity_type: "无人艇",
            status: "active",
            confidence: 1,
            is_manual: true,
          },
          {
            id: "extracted-orphan",
            kind: "entity",
            label: "历史孤立节点",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.8,
          },
        ]}
        rootEntityId=""
      />,
    );

    expect(screen.getByText("新建无人艇")).toBeInTheDocument();
    expect(screen.queryByText("历史孤立节点")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "显示孤立节点（1）" }));
    expect(screen.getByText("历史孤立节点")).toBeInTheDocument();
  });

  it("uses relationship time visibility instead of always showing manual nodes", () => {
    const nodes = [
      {
        id: "manual-with-time",
        kind: "entity" as const,
        label: "有时间关系的手工节点",
        entity_type: "Equipment",
        status: "active",
        confidence: 1,
        is_manual: true,
      },
    ];
    const { rerender } = render(
      <ReportGraphGraph
        alwaysVisibleNodeIds={new Set()}
        edges={[]}
        emptyText="empty"
        nodes={nodes}
        rootEntityId=""
      />,
    );

    expect(screen.queryByText("有时间关系的手工节点")).not.toBeInTheDocument();

    rerender(
      <ReportGraphGraph
        alwaysVisibleNodeIds={new Set(["manual-with-time"])}
        edges={[]}
        emptyText="empty"
        nodes={nodes}
        rootEntityId=""
      />,
    );
    expect(screen.getByText("有时间关系的手工节点")).toBeInTheDocument();
  });

  it("keeps existing node positions stable across incremental frame updates", () => {
    const baseNodes = [
      {
        id: "entity-1",
        kind: "entity" as const,
        label: "节点一",
        entity_type: "Equipment",
        status: "active",
        confidence: 0.95,
      },
      {
        id: "entity-2",
        kind: "entity" as const,
        label: "节点二",
        entity_type: "Equipment",
        status: "active",
        confidence: 0.9,
      },
    ];
    const baseEdges = [
      {
        id: "edge-1",
        source: "entity-1",
        target: "entity-2",
        label: "关联",
        predicate_id: "predicate-1",
        assertion_id: "assertion-1",
        event_id: null,
        kind: "direct" as const,
        occurred_at: null,
        valid_from: null,
        valid_to: null,
        modality: "actual",
        confidence: 0.9,
        status: "published",
      },
    ];
    const { rerender } = render(
      <ReportGraphGraph
        edges={baseEdges}
        emptyText="empty"
        layoutKey="stable-layout"
        nodes={baseNodes}
        rootEntityId=""
        showAllNodes
      />,
    );
    const firstBefore = screen
      .getByText("节点一")
      .closest('g[role="button"]')
      ?.getAttribute("transform");
    const secondBefore = screen
      .getByText("节点二")
      .closest('g[role="button"]')
      ?.getAttribute("transform");

    rerender(
      <ReportGraphGraph
        edges={[
          ...baseEdges,
          {
            ...baseEdges[0],
            id: "edge-2",
            source: "entity-2",
            target: "entity-3",
            assertion_id: "assertion-2",
          },
        ]}
        emptyText="empty"
        layoutKey="stable-layout"
        nodes={[
          ...baseNodes,
          {
            id: "entity-3",
            kind: "entity" as const,
            label: "节点三",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.85,
          },
        ]}
        rootEntityId=""
        showAllNodes
      />,
    );

    expect(screen.getByText("节点一").closest('g[role="button"]')?.getAttribute("transform")).toBe(
      firstBefore,
    );
    expect(screen.getByText("节点二").closest('g[role="button"]')?.getAttribute("transform")).toBe(
      secondBefore,
    );
    expect(screen.getByText("节点三")).toBeInTheDocument();
  });

  it("renders derived states separately and offers fit-all view", () => {
    render(
      <ReportGraphGraph
        derivedStates={[
          {
            id: "derived-1",
            space_id: "space-1",
            graph_id: "graph-1",
            subject_entity_id: "entity-1",
            subject_name: "辽宁舰",
            state_type: "准备出港",
            title: "辽宁舰准备出港",
            status: "inferred",
            review_status: "pending",
            confidence: 0.82,
            valid_from: "2026-12-15T00:00:00Z",
            valid_to: "2026-12-15T12:00:00Z",
            expires_at: "2026-12-15T12:00:00Z",
            rule_profile_id: "rule-1",
            rule_version: "v1",
            rule_checksum: "checksum",
            input_fact_ids: ["assertion-1"],
            evidence_ids: ["evidence-1"],
            explanation: "满足驻泊和补给条件",
            calculated_at: "2026-12-15T00:00:00Z",
          },
        ]}
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "辽宁舰",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.95,
          },
        ]}
        rootEntityId="entity-1"
      />,
    );

    expect(screen.getByText("推导 · 准备出港")).toBeInTheDocument();
    expect(screen.getByText(/推导状态 1 个（紫色虚线，非抽取关系）/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "适应全部图谱节点" })).toBeInTheDocument();
  });

  it("renders a bounded neighborhood and reports node selection", () => {
    const onNodeSelect = vi.fn();
    render(
      <ReportGraphGraph
        edges={[
          {
            id: "assertion-1",
            source: "entity-1",
            target: "entity-2",
            label: "指挥",
            predicate_id: "predicate-1",
            assertion_id: "assertion-1",
            event_id: null,
            kind: "direct",
            occurred_at: null,
            valid_from: null,
            valid_to: null,
            modality: "actual",
            confidence: 0.95,
            status: "published",
          },
        ]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "东海舰队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-2",
            kind: "entity",
            label: "第3支队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-3",
            kind: "entity",
            label: "第4支队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
        ]}
        onNodeSelect={onNodeSelect}
        rootEntityId="entity-1"
      />,
    );

    expect(screen.getByText("东海舰队")).toBeInTheDocument();
    expect(screen.getByText("指挥")).toBeInTheDocument();
    expect(screen.queryByText("第4支队")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "显示孤立节点（1）" }));
    expect(screen.getByText("第4支队")).toBeInTheDocument();
    const thirdFleet = screen.getByText("第3支队");
    const graph = screen.getByLabelText("报图文关系邻域图");
    fireEvent.pointerDown(thirdFleet, {
      clientX: 100,
      clientY: 100,
      pointerId: 1,
    });
    fireEvent.pointerUp(graph, { pointerId: 1 });
    expect(onNodeSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "entity-2" }));
    fireEvent.click(screen.getByLabelText("放大图谱"));
    expect(screen.queryByText("120%")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("重置布局"));
    expect(screen.getByText("东海舰队")).toBeInTheDocument();
    expect(screen.getByText("第4支队")).toBeInTheDocument();
  });

  it("treats small pointer jitter as a node click", () => {
    const onNodeSelect = vi.fn();
    render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "东海舰队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
        ]}
        onNodeSelect={onNodeSelect}
        rootEntityId="entity-1"
      />,
    );

    const node = screen.getByText("东海舰队");
    const graph = screen.getByLabelText("报图文关系邻域图");
    fireEvent.pointerDown(node, {
      clientX: 100,
      clientY: 100,
      pointerId: 1,
    });
    fireEvent.pointerMove(graph, {
      clientX: 101,
      clientY: 101,
      pointerId: 1,
    });
    fireEvent.pointerUp(graph, { pointerId: 1 });

    expect(onNodeSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "entity-1" }));
  });

  it("opens node details from a regular click", () => {
    const onNodeSelect = vi.fn();
    render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "一个名称非常长的实体，用于验证悬停和点击详情",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
        ]}
        onNodeSelect={onNodeSelect}
        rootEntityId="entity-1"
      />,
    );

    fireEvent.click(screen.getAllByText(/一个名称非常长/)[0]);
    expect(onNodeSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "entity-1" }));
  });

  it("does not mark the first node as a root in overview mode", () => {
    const { container } = render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "第一个实体",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-2",
            kind: "entity",
            label: "第二个实体",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.9,
          },
        ]}
        rootEntityId=""
      />,
    );

    expect(container.querySelectorAll('[data-root="true"]')).toHaveLength(0);
  });

  it("shows every node by default when requested in overview mode", () => {
    render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "第一个实体",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-2",
            kind: "entity",
            label: "第二个实体",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.9,
          },
        ]}
        rootEntityId=""
        showAllNodes
      />,
    );

    expect(screen.getByText("第一个实体")).toBeInTheDocument();
    expect(screen.getByText("第二个实体")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "隐藏孤立节点" }));
    expect(screen.queryByText("第一个实体")).not.toBeInTheDocument();
  });

  it("shows all labels in dense graphs by default and can condense them", () => {
    const nodes = Array.from({ length: 21 }, (_, index) => ({
      id: `entity-${index}`,
      kind: "entity" as const,
      label: `节点${index.toString().padStart(2, "0")}`,
      entity_type: "Equipment",
      status: "active",
      confidence: 0.9,
    }));
    const edges = Array.from({ length: 20 }, (_, index) => ({
      id: `edge-${index}`,
      source: "entity-0",
      target: `entity-${index + 1}`,
      label: "关联",
      predicate_id: "predicate-1",
      assertion_id: `assertion-${index}`,
      event_id: null,
      kind: "direct" as const,
      occurred_at: null,
      valid_from: null,
      valid_to: null,
      modality: "actual",
      confidence: 0.9,
      status: "published",
    }));
    render(<ReportGraphGraph edges={edges} emptyText="empty" nodes={nodes} rootEntityId="" />);

    expect(screen.getByText("节点20")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "精简名称" }));
    expect(screen.queryByText("节点20")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "显示全部名称" }));
    expect(screen.getByText("节点20")).toBeInTheDocument();
  });

  it("opens node details when the visible label is clicked", () => {
    const onNodeSelect = vi.fn();
    render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "东岸甲训练港综合保障与联合演训指挥区域",
            entity_type: "Facility",
            status: "active",
            confidence: 0.95,
          },
        ]}
        onNodeSelect={onNodeSelect}
        rootEntityId="entity-1"
      />,
    );

    fireEvent.click(screen.getByText("东岸甲训练港综合保障与联合演训指挥区域"));
    expect(onNodeSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "entity-1" }));
  });

  it("uses evidence lanes and keeps secondary evidence labels compact", () => {
    const semanticNodes = Array.from({ length: 18 }, (_, index) => ({
      id: `entity-${index}`,
      kind: "entity" as const,
      label: `实体${index}`,
      entity_type: "Equipment",
      status: "active",
      confidence: 0.9,
    }));
    render(
      <ReportGraphGraph
        edges={[]}
        emptyText="empty"
        nodes={[
          ...semanticNodes,
          {
            id: "assertion-1",
            kind: "assertion",
            label: "关系事实",
            entity_type: "Assertion",
            status: "published",
            confidence: 0.9,
          },
          {
            id: "evidence-1",
            kind: "evidence",
            label: "原文证据",
            entity_type: "Evidence",
            status: "source",
            confidence: 1,
          },
        ]}
        rootEntityId=""
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "显示孤立节点（20）" }));
    const evidenceNode = screen.getByLabelText("节点：原文证据");
    const assertionNode = screen.getByLabelText("节点：关系事实");
    const entityNode = screen.getByLabelText("节点：实体0");
    const yFromTransform = (element: HTMLElement) => {
      const match = element.getAttribute("transform")?.match(/translate\([^,]+,\s*([^)]+)\)/);
      return Number(match?.[1]);
    };

    expect(yFromTransform(evidenceNode)).toBeLessThan(yFromTransform(assertionNode));
    expect(yFromTransform(assertionNode)).toBeLessThan(yFromTransform(entityNode));
    expect(screen.getByText("原文证据")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "精简名称" }));
    expect(screen.queryByText("原文证据")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "显示全部名称" }));
    expect(screen.getByText("原文证据")).toBeInTheDocument();
  });

  it("does not draw relationships whose endpoints are absent from the current graph", () => {
    const { container } = render(
      <ReportGraphGraph
        edges={[
          {
            id: "stale-evidence-edge",
            source: "missing-report",
            target: "missing-chunk",
            label: "CONTAINS",
            predicate_id: "",
            assertion_id: "",
            event_id: null,
            kind: "direct",
            occurred_at: null,
            valid_from: null,
            valid_to: null,
            modality: "actual",
            confidence: 1,
            status: "source",
          },
        ]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "当前实体",
            entity_type: "Equipment",
            status: "active",
            confidence: 0.9,
          },
        ]}
        rootEntityId=""
      />,
    );

    expect(container.querySelectorAll('path[role="button"]')).toHaveLength(0);
  });

  it("marks historical relation edges with their temporal state", () => {
    const { container } = render(
      <ReportGraphGraph
        edges={[
          {
            id: "ended-relation",
            source: "entity-1",
            target: "entity-2",
            label: "停靠",
            predicate_id: "predicate-1",
            assertion_id: "assertion-1",
            event_id: null,
            kind: "direct",
            occurred_at: null,
            valid_from: "2026-11-01T00:00:00.000Z",
            valid_to: "2026-11-03T00:00:00.000Z",
            modality: "actual",
            confidence: 0.95,
            status: "published",
            evidence_ids: ["evidence-1"],
          },
        ]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "军舰A",
            entity_type: "Equipment",
            status: "active",
            confidence: 1,
          },
          {
            id: "entity-2",
            kind: "entity",
            label: "港口X",
            entity_type: "Facility",
            status: "active",
            confidence: 1,
          },
        ]}
        rootEntityId="entity-1"
        temporalContext={{
          ...DEFAULT_TEMPORAL_CONTEXT,
          mode: "point",
          at: "2026-11-04T00:00:00.000Z",
        }}
      />,
    );

    expect(container.querySelector('path[data-validity="expired"]')).toBeInTheDocument();
    expect(screen.getByText(/1 条证据/)).toBeInTheDocument();
  });
});
