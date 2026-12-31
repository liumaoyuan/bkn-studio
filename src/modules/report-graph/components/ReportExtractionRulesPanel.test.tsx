/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReportGraphRuleCatalog } from "@/modules/report-graph/types/report-graph";

const mocks = vi.hoisted(() => ({
  getRules: vi.fn(),
  compileAdapterRuleDraft: vi.fn(),
  uploadRule: vi.fn(),
  getRuleTemplate: vi.fn(),
  getAdapterRuleTemplate: vi.fn(),
  previewRule: vi.fn(),
  deleteRule: vi.fn(),
  copyRule: vi.fn(),
  getRulePackage: vi.fn(),
  recomputeDerivedStates: vi.fn(),
  messageError: vi.fn(),
  messageSuccess: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => {
  const message = {
    error: mocks.messageError,
    success: mocks.messageSuccess,
  };
  return {
    useAppServices: () => ({ message }),
  };
});

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    getRules: mocks.getRules,
    compileAdapterRuleDraft: mocks.compileAdapterRuleDraft,
    uploadRule: mocks.uploadRule,
    getRuleTemplate: mocks.getRuleTemplate,
    getAdapterRuleTemplate: mocks.getAdapterRuleTemplate,
    previewRule: mocks.previewRule,
    deleteRule: mocks.deleteRule,
    copyRule: mocks.copyRule,
    getRulePackage: mocks.getRulePackage,
    recomputeDerivedStates: mocks.recomputeDerivedStates,
  },
}));

import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function catalog(name: string): ReportGraphRuleCatalog {
  return {
    precedence: ["explicit_user", "default", "builtin_fallback"],
    effective: {
      source: "default",
      rule_profile_id: "",
      version: `version-${name}`,
      checksum: `checksum-${name}`,
      name,
      content: `content-${name}`,
    },
    default: {
      source: "default",
      rule_profile_id: "",
      version: `version-${name}`,
      checksum: `checksum-${name}`,
      name,
      content: `content-${name}`,
    },
    user_profiles: [],
  };
}

describe("ReportExtractionRulesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ignores a stale response after the data space changes", async () => {
    const first = deferred<ReportGraphRuleCatalog>();
    const second = deferred<ReportGraphRuleCatalog>();
    mocks.getRules.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const { rerender } = render(<ReportExtractionRulesPanel spaceId="space-a" />);
    rerender(<ReportExtractionRulesPanel spaceId="space-b" />);
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve(catalog("space-b rules"));
      await second.promise;
    });
    expect(await screen.findByText("space-b rules")).toBeInTheDocument();

    await act(async () => {
      first.resolve(catalog("space-a rules"));
      await first.promise;
    });
    await waitFor(() => {
      expect(screen.queryByText("space-a rules")).not.toBeInTheDocument();
    });
    expect(screen.getByText("space-b rules")).toBeInTheDocument();
    expect(screen.queryByText("content-space-b rules")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("reportGraph.rules.defaultAndTemplates"));
    expect(screen.getByText("reportGraph.rules.referenceTemplatesHint")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.rules.sharedDefaultTitle")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.rules.defaultBehaviorDocument")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.rules.defaultBehaviorSpreadsheet")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /reportGraph.rules.previewSystemDefaultRule/,
      }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: /reportGraph.rules.previewSystemDefaultRule/,
      }),
    );
    expect(await screen.findByText("content-space-b rules")).toBeInTheDocument();
  });

  it.each(["agent", "no_agent"] as const)(
    "previews the effective system rule in %s mode",
    async (mode) => {
      mocks.getRules.mockResolvedValue(catalog(`${mode} default`));

      render(<ReportExtractionRulesPanel mode={mode} showModeTabs={false} spaceId="space-a" />);

      fireEvent.click(
        await screen.findByRole("button", {
          name:
            mode === "agent"
              ? /reportGraph.rules.previewEffectiveRule/
              : /reportGraph.rules.previewSystemDefaultStrategy/,
        }),
      );
      expect(await screen.findByText(`content-${mode} default`)).toBeInTheDocument();
      if (mode === "agent") {
        expect(screen.getByText("reportGraph.rules.templateHowToTitle")).toBeInTheDocument();
      } else {
        expect(
          screen.getByText("reportGraph.rules.noAgentStrategyPreviewHint"),
        ).toBeInTheDocument();
      }
    },
  );

  it("uploads a user-provided rule template and reloads the rule catalog", async () => {
    mocks.getRules.mockResolvedValueOnce(catalog("default rules")).mockResolvedValueOnce({
      ...catalog("default rules"),
      user_profiles: [
        {
          id: "uploaded-user-rule",
          name: "user-template.yaml",
          file_name: "user-template.yaml",
          media_type: "application/yaml",
          checksum: "uploaded-user-checksum",
          version: "user-rule-uploaded-user-rule-v1",
          active: false,
          priority: 0,
          created_by: "analyst",
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          content: "schema_version: '1'\nkind: user_rule\n",
          rule_format: "structured-v1",
          schema_version: "1",
          application_mode: "extend",
          no_agent_compatible: true,
        },
      ],
    });
    mocks.uploadRule.mockResolvedValue({ id: "uploaded-user-rule" });

    const { container } = render(<ReportExtractionRulesPanel mode="no_agent" spaceId="space-a" />);
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledTimes(1));

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const template = new File(["schema_version: '1'\nkind: user_rule\n"], "user-template.yaml", {
      type: "application/yaml",
    });
    fireEvent.change(input, { target: { files: [template] } });

    await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
    const uploaded = mocks.uploadRule.mock.calls[0][0] as File;
    expect(uploaded.name).toBe("user-template.yaml");
    expect(mocks.uploadRule.mock.calls[0][1]).toBe("user-template.yaml");
    expect(mocks.uploadRule.mock.calls[0][2]).toEqual({ ruleMode: "no_agent" });
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledTimes(2));
    expect(mocks.messageSuccess).toHaveBeenCalledWith("reportGraph.rules.uploaded");
    fireEvent.click(screen.getByText("reportGraph.rules.userProfiles"));
    expect(
      await screen.findByText("user-template.yaml", { selector: "strong" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: /reportGraph.rules.previewTemplate/,
      }),
    );
    expect(
      await screen.findByText("reportGraph.rules.uploadedRulePreviewHint"),
    ).toBeInTheDocument();
    expect(screen.getByText(/schema_version: '1'/)).toBeInTheDocument();
  });

  it("explains derived-state rules and supports manual recomputation", async () => {
    mocks.getRules.mockResolvedValue(catalog("default rules"));
    mocks.recomputeDerivedStates.mockResolvedValue({ items: [] });

    render(<ReportExtractionRulesPanel mode="no_agent" spaceId="space-a" />);

    fireEvent.click(await screen.findByText("reportGraph.rules.derivationManagementTitle"));
    expect(
      screen.getByText("reportGraph.rules.derivationManagementDescription"),
    ).toBeInTheDocument();
    expect(screen.getByText("reportGraph.rules.derivationStep1")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.rules.derivationStep3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "reportGraph.rules.recomputeDerivation" }));
    await waitFor(() => expect(mocks.recomputeDerivedStates).toHaveBeenCalledTimes(1));
    expect(mocks.messageSuccess).toHaveBeenCalledWith("reportGraph.rules.derivationRecomputed");
  });

  it("compiles a natural-language rule into an adapter draft only after confirmation", async () => {
    mocks.getRules.mockResolvedValue({
      ...catalog("default rules"),
      user_profiles: [
        {
          id: "rule-nl",
          name: "射击公告自然语言规则",
          file_name: "rules.md",
          media_type: "text/markdown",
          checksum: "rule-checksum",
          version: "user-rule-rule-nl-v1",
          active: false,
          priority: 0,
          created_by: "analyst",
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          content: "公告编号：MyNo",
          rule_format: "natural_language",
        },
      ],
    });
    mocks.compileAdapterRuleDraft.mockResolvedValue({
      adapter: "shooting_bulletin",
      application_mode: "extend",
      document: { kind: "adapter_rule" },
      content: "schema_version: '1'\nkind: adapter_rule\n",
      checksum: "draft-checksum",
      warnings: ["请人工确认"],
      requires_confirmation: true,
      recognized_items: 1,
      source_rule: {
        profile_id: "rule-nl",
        version: "user-rule-rule-nl-v1",
        checksum: "rule-checksum",
        name: "射击公告自然语言规则",
      },
    });
    mocks.uploadRule.mockResolvedValue({
      id: "uploaded-adapter",
    });

    render(<ReportExtractionRulesPanel spaceId="space-a" />);
    fireEvent.click(await screen.findByText("reportGraph.rules.userProfiles"));
    fireEvent.click(await screen.findByText("reportGraph.rules.compileAdapterDraft"));
    expect(await screen.findByText("reportGraph.rules.adapterDraftTitle")).toBeInTheDocument();
    expect(screen.getByText("请人工确认")).toBeInTheDocument();
    expect(mocks.uploadRule).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("reportGraph.rules.confirmAdapterDraft"));
    await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
    const uploaded = mocks.uploadRule.mock.calls[0][0] as File;
    expect(uploaded.name).toContain("adapter-rule.yaml");
  });

  it("shows categorized built-in templates and saves an editable spreadsheet mapping draft", async () => {
    mocks.getRules.mockResolvedValue(catalog("default rules"));
    mocks.getAdapterRuleTemplate.mockResolvedValue({
      filename: "spreadsheet-table-adapter-rules.yaml",
      content: "schema_version: '1'\nkind: adapter_rule\nadapter: spreadsheet_table\n",
    });
    mocks.uploadRule.mockResolvedValue({ id: "uploaded-spreadsheet-rule" });

    render(<ReportExtractionRulesPanel spaceId="space-a" />);
    fireEvent.click(await screen.findByText("reportGraph.rules.defaultAndTemplates"));
    expect(
      (await screen.findAllByText("reportGraph.rules.categorySpreadsheet")).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("reportGraph.rules.referenceTemplate").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("reportGraph.rules.newMappingDraft"));
    expect(await screen.findByText("reportGraph.rules.mappingDraftTitle")).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.getAdapterRuleTemplate).toHaveBeenCalledWith(
        "spreadsheet_table",
        "yaml",
        "agent",
      ),
    );
    const editor = screen.getByLabelText("reportGraph.rules.mappingContent");
    fireEvent.change(editor, {
      target: { value: "schema_version: '1'\nname: custom-table-rule\n" },
    });
    fireEvent.click(screen.getByText("reportGraph.rules.saveMappingDraft"));
    await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
    const uploaded = mocks.uploadRule.mock.calls[0][0] as File;
    expect(uploaded.name).toBe("spreadsheet-table-adapter-rules.yaml");
    expect(mocks.uploadRule.mock.calls[0][1]).toBe("reportGraph.rules.spreadsheetDraftDefaultName");
  });

  it("previews a sample file against a selected adapter rule", async () => {
    mocks.getRules.mockResolvedValue({
      ...catalog("default rules"),
      user_profiles: [
        {
          id: "sheet-rule",
          name: "舰艇活动通用表规则",
          file_name: "table.yaml",
          media_type: "application/yaml",
          checksum: "sheet-checksum",
          version: "user-rule-sheet-rule-v1",
          active: true,
          priority: 0,
          created_by: "analyst",
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          content: "{}",
          rule_format: "adapter-v1",
          adapter: "spreadsheet_table",
          preview_supported: true,
          no_agent_compatible: true,
        },
      ],
    });
    mocks.previewRule.mockResolvedValue({
      filename: "sample.csv",
      rule: {
        profile_id: "sheet-rule",
        version: "user-rule-sheet-rule-v1",
        checksum: "sheet-checksum",
        adapter: "spreadsheet_table",
        application_mode: "extend",
        applicable_file_types: ["csv"],
      },
      metadata: {
        recognized_headers: [{ file: "sample.csv", sheet: "", headers: ["舰号", "地点"] }],
        mapped_columns: { ship_no: "舰号", location: "地点" },
      },
      warnings: [],
      counts: {
        records: 1,
        mentions: 2,
        entities: 2,
        relations: 1,
        events: 1,
        dedup: 0,
        skipped_rows: 0,
      },
      samples: [
        {
          record_id: "table-1",
          title: "101靠泊",
          location_key: "location",
          mentions: [
            { surface: "101", entity_type: "Equipment", attributes: {} },
            { surface: "左营港", entity_type: "Location", attributes: {} },
          ],
          relations: [{ predicate: "位于", subject_key: "ship", object_key: "location" }],
        },
      ],
    });

    render(<ReportExtractionRulesPanel spaceId="space-a" />);
    fireEvent.click(await screen.findByText("reportGraph.rules.userProfiles"));
    fireEvent.click(screen.getByRole("button", { name: /reportGraph.rules.previewRule/ }));
    expect(
      screen.getByText(/reportGraph.rules.previewRule · 舰艇活动通用表规则/),
    ).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    const fileInput = dialog.querySelector<HTMLInputElement>('input[type="file"]');
    const sample = new File(["舰号,地点\n101,左营港\n"], "sample.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput!, { target: { files: [sample] } });
    fireEvent.click(within(dialog).getByRole("button", { name: "reportGraph.rules.previewRule" }));
    await waitFor(() =>
      expect(mocks.previewRule).toHaveBeenCalledWith(sample, "sheet-rule", "agent"),
    );
    expect(await screen.findByText(/reportGraph.rules.previewEvents/)).toBeInTheDocument();
  });

  it("keeps the current library visible and copies an adapter rule for independent publishing", async () => {
    mocks.getRules.mockImplementation((mode: string) =>
      Promise.resolve({
        ...catalog(`${mode} default`),
        mode,
        user_profiles:
          mode === "no_agent"
            ? [
                {
                  id: "shooting-rule",
                  name: "无 Agent 射击规则",
                  file_name: "shooting.yaml",
                  media_type: "application/yaml",
                  checksum: "shooting-checksum",
                  version: "user-rule-shooting-rule-v1",
                  active: true,
                  priority: 0,
                  created_by: "analyst",
                  created_at: "2026-12-10T00:00:00Z",
                  updated_at: "2026-12-10T00:00:00Z",
                  content: "{}",
                  rule_format: "adapter-v1",
                  adapter: "shooting_bulletin",
                  rule_mode: "no_agent",
                  rule_modes: ["no_agent"],
                  preview_supported: true,
                },
              ]
            : [],
      }),
    );
    mocks.copyRule.mockResolvedValue({ id: "copied-rule" });

    render(<ReportExtractionRulesPanel mode="no_agent" spaceId="space-a" />);
    expect(await screen.findByText("no_agent default")).toBeInTheDocument();
    fireEvent.click(screen.getByText("reportGraph.rules.userProfiles"));
    fireEvent.click(
      await screen.findByRole("button", { name: /reportGraph.rules.copyToOtherMode/ }),
    );
    await waitFor(() => expect(mocks.copyRule).toHaveBeenCalledWith("shooting-rule", "agent"));
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(mocks.getRules).toHaveBeenCalledWith("no_agent");
    expect(screen.queryByText("agent default")).not.toBeInTheDocument();
  });

  it.each(["agent", "no_agent"] as const)(
    "shows the complete %s template package",
    async (mode) => {
      mocks.getRules.mockResolvedValue({
        ...catalog("default rules"),
        mode,
        templates: [
          {
            key: "document_text",
            category: "document",
            adapter: "document_text",
            name: "普通文档规则",
            description: "文档规则",
            rule_format: "structured-v1",
            file_types: ["txt", "pdf"],
            builtin: true,
            mode,
            rule_mode: mode,
          },
        ],
      });
      mocks.getRulePackage.mockResolvedValue({
        key: "document_text",
        category: "document",
        adapter: "document_text",
        name: "普通文档规则",
        description: "文档规则",
        mode,
        rule_mode: mode,
        rule_format: "structured-v1",
        file_types: ["txt", "pdf"],
        builtin: true,
        filename: "document.yaml",
        content: "schema_version: '1'",
        guide_filename: "guide.md",
        guide: "字段说明内容",
        schema_filename: "schema.json",
        json_schema: { type: "object" },
        sample: {
          filename: "sample.txt",
          media_type: "text/plain",
          encoding: "utf-8",
          content: "样例文本",
        },
      });

      render(<ReportExtractionRulesPanel mode={mode} spaceId="space-a" />);
      fireEvent.click(await screen.findByText("reportGraph.rules.defaultAndTemplates"));
      fireEvent.click(screen.getByRole("button", { name: /reportGraph.rules.previewTemplate/ }));
      await waitFor(() =>
        expect(mocks.getRulePackage).toHaveBeenCalledWith(
          "document",
          mode,
          mode === "agent" ? "md" : "yaml",
        ),
      );
      expect(await screen.findByText("字段说明内容")).toBeInTheDocument();
      expect(screen.getByText(/"type": "object"/)).toBeInTheDocument();
    },
  );

  it("asks for a target category when uploading an Agent natural-language rule", async () => {
    mocks.getRules.mockResolvedValue(catalog("agent default"));
    mocks.uploadRule.mockResolvedValue({ id: "natural-rule" });

    const { container } = render(<ReportExtractionRulesPanel mode="agent" spaceId="space-a" />);
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledWith("agent"));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["抽取舰船和港口。"], "natural-rule.md", {
      type: "text/markdown",
    });
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByText("reportGraph.rules.chooseTargetCategoryTitle"),
    ).toBeInTheDocument();
    expect(mocks.uploadRule).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "reportGraph.rules.confirmUpload" }));
    await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
    expect(mocks.uploadRule.mock.calls[0][2]).toEqual({
      ruleMode: "agent",
      targetCategory: "document",
      tableType: "",
    });
  });

  it("creates a valid No-Agent YAML rule from the visual builder", async () => {
    mocks.getRules.mockResolvedValue(catalog("no-agent default"));
    mocks.uploadRule.mockResolvedValue({ id: "visual-rule" });

    render(<ReportExtractionRulesPanel mode="no_agent" spaceId="space-a" />);
    fireEvent.click(await screen.findByRole("button", { name: /reportGraph.rules.visualCreate/ }));
    expect(await screen.findByText("reportGraph.rules.visualBuilderTitle")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "reportGraph.rules.saveGeneratedRule" }));

    await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
    const uploaded = mocks.uploadRule.mock.calls[0][0] as File;
    expect(uploaded.name).toMatch(/\.yaml$/);
    expect(mocks.uploadRule.mock.calls[0][2]).toEqual({
      ruleMode: "no_agent",
      targetCategory: "document",
      tableType: "",
    });
  });

  it.each([
    ["markdown", "reportGraph.rules.formatMarkdown", ".md", "text/markdown", "## 抽取要求"],
    ["yaml", "reportGraph.rules.formatYaml", ".yaml", "application/yaml", "rule_mode: agent"],
    ["json", "reportGraph.rules.formatJson", ".json", "application/json", '"rule_mode": "agent"'],
  ] as const)(
    "creates an Agent %s rule from the visual builder",
    async (format, option, extension, mediaType, expectedContent) => {
      mocks.getRules.mockResolvedValue(catalog("agent default"));
      mocks.uploadRule.mockResolvedValue({ id: `visual-agent-${format}` });

      render(<ReportExtractionRulesPanel mode="agent" spaceId="space-a" />);
      fireEvent.click(
        await screen.findByRole("button", { name: /reportGraph.rules.visualCreate/ }),
      );
      expect(await screen.findByText("reportGraph.rules.visualBuilderTitle")).toBeInTheDocument();

      if (format !== "markdown") {
        fireEvent.mouseDown(
          screen.getByRole("combobox", {
            name: "reportGraph.rules.ruleFileFormat",
          }),
        );
        fireEvent.click(await screen.findByText(option));
      }

      fireEvent.click(screen.getByRole("button", { name: "reportGraph.rules.saveGeneratedRule" }));

      await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
      const uploaded = mocks.uploadRule.mock.calls[0][0] as File;
      expect(uploaded.name.endsWith(extension)).toBe(true);
      expect(uploaded.type).toBe(mediaType);
      expect(await readFile(uploaded)).toContain(expectedContent);
      expect(mocks.uploadRule.mock.calls[0][2]).toEqual({
        ruleMode: "agent",
        targetCategory: "document",
        tableType: "",
      });
    },
  );

  it("locks execution pages to the current mode without showing the other mode tab", async () => {
    mocks.getRules.mockResolvedValue(catalog("agent default"));

    render(<ReportExtractionRulesPanel mode="agent" showModeTabs={false} spaceId="space-a" />);

    expect(await screen.findByText("agent default")).toBeInTheDocument();
    expect(mocks.getRules).toHaveBeenCalledWith("agent");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getByText("reportGraph.rules.templateLockedModeHint")).toBeInTheDocument();
  });
});
