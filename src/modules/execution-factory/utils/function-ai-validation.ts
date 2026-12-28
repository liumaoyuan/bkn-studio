/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { SyntaxNode } from "@lezer/common";
import { parser } from "@lezer/python";

import type { FunctionParameterDef } from "../types/function-input";
import type { FunctionAiApplyResult } from "./function-ai-content";

export type FunctionMetadata = Extract<FunctionAiApplyResult, { type: "metadata" }>;
type Parameter = { name: string; type?: string; required: boolean };
type Signature = { parameters?: Parameter[]; outputKeys?: string[] };

const aliases = new Map([
  ["int", "number"],
  ["integer", "number"],
  ["str", "string"],
  ["float", "number"],
  ["bool", "boolean"],
  ["dict", "object"],
  ["list", "array"],
]);
const types = new Set(aliases.values());

function annotationType(annotation: string) {
  const type = annotation
    .replace(/^:\s*/, "")
    .replace(/\s|['"]/g, "")
    .replace(/typing\./g, "")
    .replace(/^Optional\[(.*)\]$/, "$1")
    .replace(/\|None$/, "")
    .split("[")[0]
    .toLowerCase();
  return aliases.get(type);
}

// Only compare literal, statically known return keys. Dynamic dicts and helper functions
// cannot be inferred safely. The parser never imports or runs the submitted code.
function literalOutputKeys(body: SyntaxNode, code: string) {
  const results: string[][] = [];
  let dynamic = false;
  body.toTree().iterate({
    enter(node) {
      if (node.name === "FunctionDefinition" || node.name === "ClassDefinition") return false;
      if (node.name !== "ReturnStatement") return;
      const dict = node.node.getChild("DictionaryExpression");
      if (!dict || dict.getChild("**")) {
        dynamic = true;
        return false;
      }
      const keys: string[] = [];
      for (const colon of dict.getChildren(":")) {
        const key = colon.prevSibling;
        if (!key || key.name !== "String") {
          dynamic = true;
          break;
        }
        const value = code.slice(body.from + key.from, body.from + key.to);
        const literal = /^['"]([A-Za-z_][A-Za-z_0-9]*)['"]$/.exec(value);
        if (!literal) dynamic = true;
        else keys.push(literal[1]);
      }
      results.push(keys.sort());
      return false;
    },
  });
  if (dynamic || !results[0]?.length) return;
  if (results.every((keys) => keys.join(",") === results[0].join(","))) return results[0];
}

export function inspectPython(code: string): Signature | string {
  const tree = parser.parse(code);
  let problem = "";
  tree.iterate({
    enter(node) {
      if (node.type.isError && !problem) {
        const line = code.slice(0, node.from).split("\n").length;
        problem = `Invalid Python syntax near line ${line}. Return complete Python source only.`;
      }
    },
  });
  if (problem) return problem;
  const source = (node: SyntaxNode) => code.slice(node.from, node.to);
  const root = tree.topNode;
  const tools = root.getChildren("DecoratedStatement").filter((statement) =>
    statement.getChildren("Decorator").some((node) => /^@(?:sandbox_sdk\.)?tool\b/.test(source(node))),
  );
  if (tools.length > 1) return "Declare only one @tool entry point.";
  const entry = tools[0]?.getChild("FunctionDefinition");
  if (!entry) {
    const handler = root.getChildren("FunctionDefinition").find((node) => {
      const name = node.getChild("VariableName");
      return name && source(name) === "handler";
    });
    const body = handler?.getChild("Body");
    if (body) return { outputKeys: literalOutputKeys(body, code) };
    return "Missing entry point. Import tool from sandbox_sdk and decorate the function with @tool.";
  }
  if (!root.getChildren("ImportStatement").some((node) =>
    /^(?:from\s+sandbox_sdk\s+import\s+.*\btool\b|import\s+sandbox_sdk\b)/s.test(source(node)),
  )) return "Missing import for the sandbox_sdk tool decorator.";
  const parameters: Parameter[] = [];
  const list = entry.getChild("ParamList");
  const body = entry.getChild("Body");
  if (!list || !body) return "Incomplete function signature or body.";
  let start = true;
  let optional = false;
  let keywordOnly = false;
  for (let node = list.firstChild; node; node = node.nextSibling) {
    if (node.name === "," || node.name === "*") {
      start = true;
      if (node.name === "*") keywordOnly = true;
    } else if (node.name === "VariableName" && start) {
      start = false;
      const name = source(node);
      const annotation = node.nextSibling;
      if (annotation?.name !== "TypeDef") return `Add a type annotation for ${name}.`;
      if (parameters.some((item) => item.name === name)) return `Duplicate argument ${name}.`;
      const required = annotation.nextSibling?.name !== "AssignOp";
      if (!keywordOnly && optional && required) return `Required argument ${name} follows a default argument.`;
      optional = !required;
      parameters.push({ name, required, type: annotationType(source(annotation)) });
    }
  }
  return { parameters, outputKeys: literalOutputKeys(body, code) };
}

function checkParameters(items: FunctionParameterDef[], input: boolean, parent?: string): string {
  const names = new Set<string>();
  for (const item of items) {
    const name = item.name?.trim();
    if (!name || names.has(name)) return "Every parameter needs a distinct nonempty name.";
    names.add(name);
    const type = aliases.get(item.type ?? "") ?? item.type;
    if (!type || !types.has(type)) return `Use a JSON schema type for ${name}.`;
    item.type = type;
    const placeholder = items.length === 1 &&
      ((parent === "array" && name === "items") || (parent === "object" && name === "values"));
    if (input && !placeholder && !item.description?.trim()) return `Describe input ${name}.`;
    const children = item.sub_parameters ?? [];
    if (type === "array" && children.length !== 1) return `Declare one item type for array ${name}.`;
    if (children.length && type !== "object" && type !== "array") return `Remove children of scalar ${name}.`;
    const issue = checkParameters(children, input, type);
    if (issue) return issue;
  }
  return "";
}

// Normalize the newly parsed metadata before it reaches the editor. The source is authoritative
// for defaults, so missing required flags cannot make a mandatory input optional.
export function checkMetadata(signature: Signature, metadata: FunctionMetadata): string {
  const inputs = metadata.inputs ?? [];
  const outputs = metadata.outputs ?? [];
  const issue = checkParameters(inputs, true) || checkParameters(outputs, false);
  if (issue) return issue;
  if (signature.parameters) {
    const names = signature.parameters.map((item) => item.name);
    if (inputs.length !== names.length || inputs.some((item) => !names.includes(item.name ?? ""))) {
      return `Input names must match the signature exactly: ${JSON.stringify(names)}.`;
    }
    for (const parameter of signature.parameters) {
      const input = inputs.find((item) => item.name === parameter.name);
      if (!input) return `Missing input ${parameter.name}.`;
      if (parameter.type && parameter.type !== input.type) {
        return `Input ${parameter.name} must have type ${parameter.type}.`;
      }
      input.required = parameter.required;
    }
  }
  if (signature.outputKeys && (
    outputs.length !== signature.outputKeys.length ||
    outputs.some((item) => !signature.outputKeys?.includes(item.name ?? ""))
  )) return `Output names must match returned dictionary keys: ${JSON.stringify(signature.outputKeys)}.`;
  return "";
}
