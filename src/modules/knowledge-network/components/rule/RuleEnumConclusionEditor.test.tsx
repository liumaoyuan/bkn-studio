/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { Form } from "antd";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RuleEnumConclusionEditor } from "@/modules/knowledge-network/components/rule/RuleEnumConclusionEditor";
import { emptyRuleEnumConclusion } from "@/modules/knowledge-network/lib/rule-enum";
import type { RuleEnumConclusionValue } from "@/modules/knowledge-network/lib/rule-enum";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function ControlledEditor({
  initial,
  onChange,
}: {
  initial: RuleEnumConclusionValue;
  onChange: (value: RuleEnumConclusionValue) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <RuleEnumConclusionEditor
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      properties={[{ displayName: "金额", name: "amount", type: "double" }]}
      value={value}
    />
  );
}

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      addEventListener: () => undefined,
      addListener: () => undefined,
      dispatchEvent: () => false,
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: () => undefined,
      removeListener: () => undefined,
    }),
    writable: true,
  });
});

describe("RuleEnumConclusionEditor", () => {
  it("adds a condition to a branch", () => {
    const onChange = vi.fn();
    render(
      <ControlledEditor
        initial={{
          branches: [
            { condition: { operation: "and", sub_conditions: [] }, result: "high" },
          ],
          defaultResult: "high",
          options: [{ label: "高风险", value: "high" }],
        }}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByText("knowledgeNetwork.ruleConditionAdd"));

    expect(onChange).toHaveBeenCalled();
    const latest = onChange.mock.calls.at(-1)?.[0] as RuleEnumConclusionValue;
    expect(latest.branches[0].condition.sub_conditions).toHaveLength(1);
  });

  it("adds a condition inside a form item", () => {
    const onChange = vi.fn();
    render(
      <Form initialValues={{ enumConclusion: emptyRuleEnumConclusion() }} onValuesChange={onChange}>
        <Form.Item name="enumConclusion">
          <RuleEnumConclusionEditor
            properties={[{ displayName: "金额", name: "amount", type: "double" }]}
          />
        </Form.Item>
      </Form>,
    );

    fireEvent.click(screen.getByText("knowledgeNetwork.ruleEnumAddOption"));
    fireEvent.click(screen.getByText("knowledgeNetwork.ruleEnumAddBranch"));
    fireEvent.click(screen.getByText("knowledgeNetwork.ruleConditionAdd"));

    const latest = onChange.mock.calls.at(-1)?.[1] as {
      enumConclusion?: RuleEnumConclusionValue;
    };
    expect(latest.enumConclusion?.branches[0].condition.sub_conditions).toHaveLength(1);
  });
});
