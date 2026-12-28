/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { Form } from "antd";
import { describe, expect, it } from "vitest";

import "@/app/locales/i18n";
import { EntityAttributeEditor } from "@/modules/report-graph/components/EntityAttributeEditor";

function EditorHarness() {
  const [form] = Form.useForm();
  return (
    <Form form={form}>
      <EntityAttributeEditor form={form} />
    </Form>
  );
}

describe("EntityAttributeEditor", () => {
  it("guides users with an example and exposes friendly attribute inputs", () => {
    render(<EditorHarness />);

    expect(screen.getByText(/属性名称填“舰船类型”/)).toBeInTheDocument();
    expect(screen.getByText("暂无自定义属性，可按需添加")).toBeInTheDocument();
    expect(screen.queryByText(/JSON 对象/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /添加属性/ }));

    expect(screen.getByText("属性类型")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("例如：舰船类型")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("例如：驱逐舰")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "删除属性" })).toBeInTheDocument();
  });
});
