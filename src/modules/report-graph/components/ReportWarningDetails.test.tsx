/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import i18n from "@/app/locales/i18n";
import { ReportWarningDetails } from "@/modules/report-graph/components/ReportWarningDetails";
import {
  WARNING_META,
  mergeReportWarnings,
  warningTitleKey,
} from "@/modules/report-graph/components/warning-details";

describe("ReportWarningDetails", () => {
  it("merges parse and extraction warnings without duplicating the same notice", () => {
    expect(
      mergeReportWarnings(
        [
          { code: "pdf_ocr", message: "部分页面没有识别出文本" },
          { code: "pdf_table_warning", message: "表格解析不完整" },
        ],
        [
          { code: "pdf_ocr", message: "部分页面没有识别出文本" },
          { code: "facts_require_review", message: "待审核 2 项" },
        ],
      ),
    ).toEqual([
      { code: "pdf_ocr", message: "部分页面没有识别出文本" },
      { code: "pdf_table_warning", message: "表格解析不完整" },
      { code: "facts_require_review", message: "待审核 2 项" },
    ]);
  });

  it("explains an informational structured-rule replacement notice", () => {
    const onOpenRules = vi.fn();
    render(
      <ReportWarningDetails
        onOpenRules={onOpenRules}
        warnings={[
          {
            code: "user_structured_rules_replaced_builtin",
            message: "用户规则已替换内置业务规则。",
          },
        ]}
      />,
    );

    expect(screen.getByText("本次按用户规则替换模式执行")).toBeInTheDocument();
    expect(screen.getByText(/平台内置业务抽取规则未执行/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看规则" }));
    expect(onOpenRules).toHaveBeenCalledTimes(1);
  });

  it("shows reviewed facts as resolved and actionable warnings with next steps", () => {
    render(
      <ReportWarningDetails
        pendingReviewCount={0}
        warnings={[
          { code: "facts_require_review", message: "待审核 3 项" },
          { code: "ocr_required", message: "需要 OCR" },
        ]}
      />,
    );

    expect(screen.getByText("待审核事实已处理")).toBeInTheDocument();
    expect(screen.getByText("扫描件需要 OCR")).toBeInTheDocument();
    expect(screen.getByText(/当前待审核数量为 0/)).toBeInTheDocument();
  });

  it("uses the resolved title key when no facts remain pending review", () => {
    expect(warningTitleKey("facts_require_review", 3)).toBe(
      "reportGraph.warnings.factsRequireReview.title",
    );
    expect(warningTitleKey("facts_require_review", 0)).toBe(
      "reportGraph.warnings.factsRequireReview.resolvedTitle",
    );
  });

  it("explains quality evaluation and links to the evaluation workspace", () => {
    const onOpenEvaluation = vi.fn();
    render(
      <ReportWarningDetails
        onOpenEvaluation={onOpenEvaluation}
        warnings={[{ code: "quality_gate_nonblocking", message: "尚未评测" }]}
      />,
    );

    expect(screen.getByText("模型抽取质量尚无通过评测")).toBeInTheDocument();
    expect(screen.getByText(/不代表本次报文抽取失败/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "前往质量评测" }));
    expect(onOpenEvaluation).toHaveBeenCalledTimes(1);
  });

  it("explains an invalid non-positive duration without using the unknown fallback", () => {
    const onOpenReport = vi.fn();
    render(
      <ReportWarningDetails
        onOpenReport={onOpenReport}
        warnings={[
          {
            code: "non_positive_duration",
            message: "2026-12-21T10:00:00+08:00 至 2026-12-21T09:00:00+08:00",
          },
        ]}
      />,
    );

    expect(screen.getByText("时间区间无效，已拒绝异常结束时间")).toBeInTheDocument();
    expect(screen.getByText(/结束时间早于或等于开始时间/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看报文结果" }));
    expect(onOpenReport).toHaveBeenCalledTimes(1);
  });

  it("provides complete localized copy for every known warning code", () => {
    for (const meta of Object.values(WARNING_META)) {
      for (const language of ["zh-CN", "en-US"]) {
        for (const field of ["title", "reason", "impact", "action"]) {
          expect(
            i18n.exists(`reportGraph.warnings.${meta.key}.${field}`, {
              lng: language,
            }),
          ).toBe(true);
        }
      }
    }
  });

  it("explains unresolved image targets instead of using the unknown fallback", () => {
    render(
      <ReportWarningDetails
        warnings={[
          {
            code: "image_targets_unresolved",
            message: "检测到 68 个目标框未找到唯一可靠舰号",
          },
        ]}
      />,
    );

    expect(screen.getByText("图片目标框未匹配到可靠舰号")).toBeInTheDocument();
    expect(screen.getByText(/系统不会猜测舰号/)).toBeInTheDocument();
    expect(screen.queryByText("抽取过程产生了未分类提示")).not.toBeInTheDocument();
  });
});
