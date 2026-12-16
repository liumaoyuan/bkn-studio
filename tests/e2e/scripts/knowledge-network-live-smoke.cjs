/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");

const puppeteerModule = process.env.E2E_PUPPETEER_CORE || process.argv[2];
if (!puppeteerModule) {
  throw new Error("Set E2E_PUPPETEER_CORE or pass the puppeteer-core package path");
}
const puppeteer = require(puppeteerModule);

const baseURL = (process.env.E2E_BASE_URL || "http://127.0.0.1:8090").replace(/\/+$/, "");
const username = process.env.E2E_USERNAME || "admin";
const password = process.env.E2E_PASSWORD || "";
const chromePath =
  process.env.E2E_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const outputDir = process.env.E2E_OUTPUT_DIR || "test-results/knowledge-network-live";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (!password) throw new Error("E2E_PASSWORD is required");
fs.mkdirSync(outputDir, { recursive: true });

async function clickButtonText(page, text) {
  return page.evaluate((label) => {
    const button = Array.from(document.querySelectorAll("button")).find((item) =>
      (item.textContent || "").includes(label),
    );
    if (!button) return false;
    button.click();
    return true;
  }, text);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--lang=zh-CN"],
    defaultViewport: { width: 1600, height: 1000 },
  });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setRequestInterception(true);
  let restoreRequests = 0;
  page.on("request", (request) => {
    const url = request.url();
    if (
      request.method() === "POST" &&
      url.includes("/api/copilot/data/instance-relations/e2e-prefill/restore")
    ) {
      restoreRequests += 1;
      void request.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          item: {
            id: "e2e-prefill",
            networkId: "navy_org_ship",
            relationTypeId: "rel_ship_berths_base",
            sourceTypeId: "ship",
            sourceInstanceId: "key:S01",
            targetTypeId: "naval_base",
            targetInstanceId: "key:左营",
            properties: { note: "E2E 原值", vesselCount: 2 },
            manualEdited: false,
          },
        }),
      });
      return;
    }
    if (
      request.method() === "GET" &&
      url.includes("/api/copilot/data/instance-relations?networkId=navy_org_ship")
    ) {
      void request.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          enabled: true,
          items: [
            {
              id: "e2e-prefill",
              networkId: "navy_org_ship",
              relationTypeId: "rel_ship_berths_base",
              sourceTypeId: "ship",
              sourceInstanceId: "key:S01",
              targetTypeId: "naval_base",
              targetInstanceId: "key:左营",
              properties: { note: "E2E 原值", vesselCount: 2 },
              manualEdited: true,
            },
          ],
        }),
      });
      return;
    }
    void request.continue();
  });

  try {
    await page.goto(`${baseURL}/studio/login`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await page.waitForSelector('input[name="account"]', { timeout: 60_000 });
    await page.type('input[name="account"]', username);
    await page.type('input[name="password"]', password);
    await page.keyboard.press("Enter");
    await sleep(3_500);

    await page.goto(
      `${baseURL}/studio/knowledge-network/workspace/navy_org_ship/instance-graph?e2e=1`,
      { waitUntil: "domcontentloaded", timeout: 90_000 },
    );
    await page.waitForSelector('svg g[role="button"][aria-label]', { timeout: 60_000 });
    await sleep(2_000);

    const searchUpdated = await page.evaluate(() => {
      const input = document.querySelector('input[placeholder*="搜索实例名称"]');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "海军司令部");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    });
    assert.ok(searchUpdated, "instance graph search input should exist");
    await sleep(500);
    const searchResultClicked = await page.evaluate(() => {
      const option = Array.from(document.querySelectorAll('[role="option"]')).find((item) =>
        (item.textContent || "").includes("海军司令部"),
      );
      if (!option) return false;
      option.click();
      return true;
    });
    assert.ok(searchResultClicked, "search result should be clickable");
    await sleep(800);
    const focusedNode = await page.evaluate(() => {
      const svg = document.querySelector('svg[role="img"]');
      const selected = document.querySelector('svg g[aria-label*="海军司令部"]');
      const svgBox = svg?.getBoundingClientRect();
      const nodeBox = selected?.getBoundingClientRect();
      if (!svg || !svgBox || !nodeBox) return null;
      return {
        focusNodeId: svg.getAttribute("data-focus-node") || "",
        centerOffsetX: Math.abs(
          nodeBox.left + nodeBox.width / 2 - (svgBox.left + svgBox.width / 2),
        ),
        centerOffsetY: Math.abs(
          nodeBox.top + nodeBox.height / 2 - (svgBox.top + svgBox.height / 2),
        ),
      };
    });
    assert.ok(focusedNode?.focusNodeId, "clicking a search result should focus its node");
    assert.ok(
      focusedNode.centerOffsetX < 280 && focusedNode.centerOffsetY < 220,
      "focused node should move near the graph center",
    );

    const denseBefore = await page.evaluate(
      () => document.querySelectorAll("svg text[class*=edgeLabel]").length,
    );
    assert.equal(denseBefore, 0, "dense graph should hide edge labels by default");

    const hoverTarget = await page.evaluate(() => {
      const node = Array.from(document.querySelectorAll('svg g[role="button"][aria-label]')).find(
        (item) => (item.getAttribute("aria-label") || "").includes("海军司令部"),
      );
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    assert.ok(hoverTarget, "density hover target should exist");
    await page.mouse.move(hoverTarget.x, hoverTarget.y);
    await sleep(700);
    const denseAfter = await page.evaluate(
      () => document.querySelectorAll("svg text[class*=edgeLabel]").length,
    );
    assert.ok(denseAfter > 0, "hovering a node should expose related edge labels");

    const selectedShip = await page.evaluate(() => {
      const node = Array.from(document.querySelectorAll('svg g[role="button"][aria-label]')).find(
        (item) => (item.getAttribute("aria-label") || "").includes("中和级战车登陆舰"),
      );
      if (!node) return false;
      node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      return true;
    });
    assert.ok(selectedShip, "target ship node should exist");
    await sleep(700);
    const openedProperties = await page.evaluate(() => {
      const button = Array.from(document.querySelectorAll("button")).find((item) =>
        ["编辑关系属性", "编辑关系"].some((label) =>
          (item.getAttribute("aria-label") || "").includes(label),
        ),
      );
      if (!button) return false;
      button.click();
      return true;
    });
    assert.ok(openedProperties, "relation property editor should open");
    await sleep(400);
    const propertiesDraft = await page.evaluate(
      () => document.querySelector(".ant-modal textarea")?.value || "",
    );
    assert.match(propertiesDraft, /E2E 原值/);
    assert.match(propertiesDraft, /vesselCount/);
    assert.ok(
      await clickButtonText(page, "恢复识别原值"),
      "relation editor should expose restore for manually edited relations",
    );
    await sleep(800);
    assert.equal(restoreRequests, 1, "restore should send one POST request");

    const timelineToggle = await page.evaluate(() => {
      const label = Array.from(document.querySelectorAll("label")).find((item) =>
        (item.textContent || "").includes("按时间过滤关系"),
      );
      if (!label) return false;
      label.click();
      return true;
    });
    assert.ok(timelineToggle, "timeline toggle should exist");
    await sleep(300);
    await page.evaluate(() => {
      const tab = Array.from(document.querySelectorAll(".ant-radio-button-wrapper")).find(
        (item) => (item.textContent || "").trim() === "区间",
      );
      tab?.click();
    });
    await sleep(300);
    const dateInputs = await page.evaluate(
      () => document.querySelectorAll('input[type="date"]').length,
    );
    assert.equal(dateInputs, 2, "timeline range should expose two date inputs");

    await page.evaluate(() => {
      const tab = Array.from(document.querySelectorAll(".ant-radio-button-wrapper")).find(
        (item) => (item.textContent || "").trim() === "时刻",
      );
      tab?.click();
    });
    await sleep(300);
    const beforePlay = await page.evaluate(
      () => document.querySelector('input[aria-label="时间轴"]')?.value || "",
    );
    assert.ok(await clickButtonText(page, "播放"), "timeline play button should exist");
    await sleep(1_500);
    const playback = await page.evaluate(() => ({
      value: document.querySelector('input[aria-label="时间轴"]')?.value || "",
      paused: Array.from(document.querySelectorAll("button")).some((button) =>
        (button.textContent || "").includes("暂停"),
      ),
    }));
    assert.notEqual(playback.value, beforePlay, "playback should advance the timeline");
    assert.ok(playback.paused, "timeline should expose a pause action while playing");

    await page.goto(`${baseURL}/studio/knowledge-network/workspace/navy_org_ship/overview?e2e=1`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("button")).some((button) =>
          (button.textContent || "").includes("导入数据"),
        ),
      { timeout: 60_000 },
    );
    await clickButtonText(page, "导入数据");
    await sleep(1_500);
    const datasetSelect = (await page.$$(".ant-modal .ant-select-selector"))[2];
    assert.ok(datasetSelect, "dataset selector should exist");
    await datasetSelect.click();
    await sleep(600);
    const selectedDataset = await page.evaluate(() => {
      const option = Array.from(document.querySelectorAll(".ant-select-item-option")).find((item) =>
        (item.textContent || "").includes("tw-navy-fleet-port"),
      );
      if (!option) return false;
      option.click();
      return true;
    });
    assert.ok(selectedDataset, "CSV dataset should be selectable");
    await sleep(1_000);
    assert.ok(await clickButtonText(page, "编辑数据行"), "row editor should open");
    await sleep(1_000);
    const rowEditor = await page.evaluate(() => {
      const modal = Array.from(document.querySelectorAll(".ant-modal")).find((item) =>
        (item.textContent || "").includes("编辑导入数据行"),
      );
      return modal
        ? {
            rows: modal.querySelectorAll(".ant-table-tbody tr.ant-table-row").length,
            inputs: modal.querySelectorAll("input[class*=rowEditorInput]").length,
            text: modal.textContent || "",
          }
        : null;
    });
    assert.ok(rowEditor, "row editor modal should be visible");
    assert.equal(rowEditor.rows, 24, "CSV dataset should expose 24 editable rows");
    assert.ok(rowEditor.inputs >= 240, "CSV row editor should expose mapped columns");
    assert.match(rowEditor.text, /显示 24 \/ 24 行/);

    await page.screenshot({
      path: `${outputDir}/knowledge-network-smoke.png`,
      fullPage: true,
    });
    assert.deepEqual(pageErrors, [], "page should not emit runtime errors");
    console.log(
      JSON.stringify(
        {
          denseEdgeLabels: { before: denseBefore, afterHover: denseAfter },
          relationPropertiesPrefilled: true,
          relationRestoreVerified: true,
          searchFocusedNode: focusedNode,
          timelineRangeControls: dateInputs,
          timelineAdvanced: playback.value !== beforePlay,
          rowEditor,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
