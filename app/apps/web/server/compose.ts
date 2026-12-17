// Turns what an agent writes (simple markdown, a fields map) into what the editor stores
// (TipTap JSON, Field[]). Links are written as [[ref]] or @handle and resolved to entity ids.
import {
  cleanKey,
  FIELD_KEY_PATTERN,
  RESERVED_KEYS,
  withLinkIds,
  type Field,
} from "@workspace/shared/model";

import { stripRefBrackets } from "./refs";

/** What a ref resolves to. `fields` are needed to check {{@x.field}} references. */
export type LinkTarget = { id: string; name: string; type: string; fields: Field[] };
export type ResolveRef = (ref: string) => LinkTarget | undefined;

type TextMark = { type: string };
type TipTapNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TextMark[];
  content?: TipTapNode[];
};

// ---------- inline text ----------

// One pattern for everything inline, each alternative with its own capture groups:
//   [[ref]] or [[ref|label]]   -> a chip                  (group 1: ref)
//   {{@handle.field}}          -> a live field reference  (group 2: handle, group 3: field key)
//   **bold**                   -> bold text               (group 4)
//   *italic*                   -> italic text             (group 5)
const INLINE_PATTERN =
  /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\{\{@?([^.}\s]+)\.([A-Za-z_]\w*)\}\}|\*\*(.+?)\*\*|\*(.+?)\*/g;

/**
 * One line of text -> text nodes, chips and field references.
 * Refs that resolve to nothing are added to `unresolvedRefs` instead.
 */
function parseInline(
  text: string,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode[] {
  const nodes: TipTapNode[] = [];

  function addText(textValue: string, marks?: TextMark[]) {
    if (textValue === "") {
      return;
    }
    const textNode: TipTapNode = { type: "text", text: textValue };
    if (marks) {
      textNode.marks = marks;
    }
    nodes.push(textNode);
  }

  let endOfPreviousMatch = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const matchStart = match.index ?? 0;
    addText(text.slice(endOfPreviousMatch, matchStart));
    endOfPreviousMatch = matchStart + match[0].length;

    const [, chipRef, fieldRefHandle, fieldRefKey, boldText, italicText] = match;

    if (chipRef !== undefined) {
      const chipNode = buildChip(chipRef, resolveRef, unresolvedRefs);
      if (chipNode) {
        nodes.push(chipNode);
      }
      continue;
    }

    if (fieldRefHandle !== undefined) {
      const fieldRefNode = buildFieldRef(
        fieldRefHandle,
        fieldRefKey ?? "",
        resolveRef,
        unresolvedRefs,
      );
      if (fieldRefNode) {
        nodes.push(fieldRefNode);
      }
      continue;
    }

    if (boldText !== undefined) {
      addText(boldText, [{ type: "bold" }]);
      continue;
    }

    addText(italicText ?? "", [{ type: "italic" }]);
  }

  addText(text.slice(endOfPreviousMatch));
  return nodes;
}

function buildChip(
  ref: string,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode | undefined {
  const target = resolveRef(ref);
  if (!target) {
    unresolvedRefs.add(`[[${ref}]]`);
    return undefined;
  }
  return {
    type: "entityMention",
    attrs: { id: target.id, type: target.type, label: target.name, relation: null },
  };
}

function buildFieldRef(
  handle: string,
  key: string,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode | undefined {
  const target = resolveRef(handle);
  if (!target) {
    unresolvedRefs.add(`{{@${handle}.${key}}}`);
    return undefined;
  }

  // `.name` always works: it's the entity's name, not a field.
  const isNameReference = key === "name";
  const targetHasField = target.fields.some((field) => field.key === key);
  if (!isNameReference && !targetHasField) {
    unresolvedRefs.add(`{{@${handle}.${key}}} (${target.name} has no "${key}" field)`);
    return undefined;
  }

  return {
    type: "fieldRef",
    attrs: { id: target.id, key, type: target.type, label: `${target.name}.${key}` },
  };
}

// ---------- blocks ----------

function paragraph(content: TipTapNode[]): TipTapNode {
  if (content.length === 0) {
    return { type: "paragraph" };
  }
  return { type: "paragraph", content };
}

const HEADING_LINE = /^(#{1,4})\s+(.*)$/;
const RULE_LINE = /^\s*(---|\*\*\*)\s*$/;
const LIST_ITEM_LINE = /^\s*([-*]|\d+\.)\s+(.*)$/;
const QUOTE_LINE = /^\s*>/;
const QUOTE_MARKER = /^\s*>\s?/;

function isBlankLine(line: string) {
  return line.trim() === "";
}

/** A line that starts a heading, list, quote or rule, and so ends the paragraph before it. */
function startsAnotherBlock(line: string) {
  return (
    HEADING_LINE.test(line) ||
    LIST_ITEM_LINE.test(line) ||
    QUOTE_LINE.test(line) ||
    RULE_LINE.test(line)
  );
}

function isOrderedListMarker(marker: string) {
  return /\d/.test(marker);
}

/** The lines of a markdown document, read top to bottom. */
class LineReader {
  private lineIndex = 0;

  constructor(private lines: string[]) {}

  hasMoreLines() {
    return this.lineIndex < this.lines.length;
  }

  currentLine() {
    return this.lines[this.lineIndex] ?? "";
  }

  moveToNextLine() {
    this.lineIndex += 1;
  }
}

/**
 * Markdown subset -> TipTap blocks: paragraphs (blank-line separated; single newlines become line
 * breaks), # / ## / ### headings, - and 1. lists, > quotes, --- rules. Refs that resolve to nothing
 * are collected in `missing` instead of being written as broken chips.
 */
export function parseBody(markdown: string, resolveRef: ResolveRef) {
  const unresolvedRefs = new Set<string>();
  let content = parseBlocks(markdown, resolveRef, unresolvedRefs);
  if (content.length === 0) {
    content = [paragraph([])];
  }
  return { doc: { type: "doc", content }, missing: [...unresolvedRefs] };
}

function parseBlocks(
  markdown: string,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode[] {
  const reader = new LineReader(markdown.replace(/\r\n?/g, "\n").split("\n"));
  const blocks: TipTapNode[] = [];

  while (reader.hasMoreLines()) {
    const line = reader.currentLine();

    if (isBlankLine(line)) {
      reader.moveToNextLine();
      continue;
    }

    const headingMatch = line.match(HEADING_LINE);
    if (headingMatch) {
      blocks.push(parseHeading(headingMatch, resolveRef, unresolvedRefs));
      reader.moveToNextLine();
      continue;
    }

    if (RULE_LINE.test(line)) {
      blocks.push({ type: "horizontalRule" });
      reader.moveToNextLine();
      continue;
    }

    const firstListItemMatch = line.match(LIST_ITEM_LINE);
    if (firstListItemMatch) {
      const isOrdered = isOrderedListMarker(firstListItemMatch[1] ?? "");
      blocks.push(parseList(reader, isOrdered, resolveRef, unresolvedRefs));
      continue;
    }

    if (QUOTE_LINE.test(line)) {
      blocks.push(parseQuote(reader, resolveRef, unresolvedRefs));
      continue;
    }

    blocks.push(parseParagraph(reader, resolveRef, unresolvedRefs));
  }

  return blocks;
}

function parseHeading(
  headingMatch: RegExpMatchArray,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode {
  const hashes = headingMatch[1] ?? "";
  const headingText = headingMatch[2] ?? "";
  // The entity's name is the page title, so "#" and "##" are both the top heading level.
  const level = Math.max(1, hashes.length - 1);
  return {
    type: "heading",
    attrs: { level },
    content: parseInline(headingText.trim(), resolveRef, unresolvedRefs),
  };
}

/** List items until the list ends or switches between bullets and numbers. */
function parseList(
  reader: LineReader,
  isOrdered: boolean,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode {
  const listItems: TipTapNode[] = [];

  while (reader.hasMoreLines()) {
    const itemMatch = reader.currentLine().match(LIST_ITEM_LINE);
    if (!itemMatch) {
      break;
    }
    const itemIsOrdered = isOrderedListMarker(itemMatch[1] ?? "");
    if (itemIsOrdered !== isOrdered) {
      break;
    }
    const itemText = itemMatch[2] ?? "";
    listItems.push({
      type: "listItem",
      content: [paragraph(parseInline(itemText.trim(), resolveRef, unresolvedRefs))],
    });
    reader.moveToNextLine();
  }

  if (isOrdered) {
    return { type: "orderedList", attrs: { start: 1 }, content: listItems };
  }
  return { type: "bulletList", content: listItems };
}

/** Consecutive "> " lines, parsed as blocks of their own. */
function parseQuote(
  reader: LineReader,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode {
  const quotedLines: string[] = [];
  while (reader.hasMoreLines() && QUOTE_LINE.test(reader.currentLine())) {
    quotedLines.push(reader.currentLine().replace(QUOTE_MARKER, ""));
    reader.moveToNextLine();
  }
  return {
    type: "blockquote",
    content: parseBlocks(quotedLines.join("\n"), resolveRef, unresolvedRefs),
  };
}

/** Every line up to a blank line or the start of another kind of block, joined with line breaks. */
function parseParagraph(
  reader: LineReader,
  resolveRef: ResolveRef,
  unresolvedRefs: Set<string>,
): TipTapNode {
  const nodes: TipTapNode[] = [];
  let isFirstLine = true;

  while (reader.hasMoreLines()) {
    const line = reader.currentLine();
    if (isBlankLine(line) || startsAnotherBlock(line)) {
      break;
    }
    if (!isFirstLine) {
      nodes.push({ type: "hardBreak" });
    }
    nodes.push(...parseInline(line.trim(), resolveRef, unresolvedRefs));
    isFirstLine = false;
    reader.moveToNextLine();
  }

  return paragraph(nodes);
}

// ---------- fields ----------

/** Ref forms an agent might use for a link value: "@handle", "[[basename]]", "[[basename|Name]]", an id. */
const LINK_VALUE = /^(@[^\s,]+|\[\[[^\]]+\]\])$/;

function invalidKeyMessage(key: string) {
  const suggestedKey = cleanKey(key);
  let suggestion = "";
  if (suggestedKey !== "") {
    suggestion = ` (try "${suggestedKey}")`;
  }
  return `"${key}" isn't a valid field key${suggestion}: letters, digits and _, not starting with a digit, not "name".`;
}

/** { text: "..." } forces plain text, e.g. for text that starts with @. */
function isForcedText(value: unknown): value is { text: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const textValue = (value as { text?: unknown }).text;
  return typeof textValue === "string";
}

/** A list of refs, a string for an existing link field, or a string that looks like a single ref. */
function isLinkValue(value: unknown, currentField: Field | undefined) {
  if (Array.isArray(value)) {
    return true;
  }
  if (typeof value !== "string") {
    return false;
  }
  const isExistingLinkField = currentField?.kind === "entity";
  if (isExistingLinkField) {
    return true;
  }
  return LINK_VALUE.test(value.trim());
}

function isPlainTextValue(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** The entities the refs point at. A ref that points at nothing adds an error and is skipped. */
function resolveLinkRefs(refs: string[], resolveRef: ResolveRef, errors: string[]): LinkTarget[] {
  const targets: LinkTarget[] = [];
  for (const rawRef of refs) {
    const ref = stripRefBrackets(rawRef).trim();
    if (ref === "") {
      continue;
    }
    const target = resolveRef(ref);
    if (!target) {
      errors.push(`No entity matches "${ref}".`);
      continue;
    }
    targets.push(target);
  }
  return targets;
}

function buildLinkField(
  key: string,
  value: unknown,
  currentField: Field | undefined,
  resolveRef: ResolveRef,
  errors: string[],
): Field {
  let refs: string[];
  if (Array.isArray(value)) {
    refs = value.map(String);
  } else {
    refs = String(value).split(",");
  }
  const targets = resolveLinkRefs(refs, resolveRef, errors);

  // A list always makes a multi-link; a string keeps whatever the field already was.
  let isMultiLink = currentField?.multi;
  if (Array.isArray(value)) {
    isMultiLink = true;
  }

  const linkField: Field = { key, kind: "entity", value: "" };
  if (isMultiLink) {
    linkField.multi = true;
  }
  const refType = currentField?.refType ?? targets[0]?.type;
  if (refType) {
    linkField.refType = refType;
  }

  const targetIds = targets.map((target) => target.id);
  return withLinkIds(linkField, targetIds);
}

/** The field one value of the fields map describes, or undefined (with an error) for a bad value. */
function fieldFromValue(
  key: string,
  value: unknown,
  currentField: Field | undefined,
  resolveRef: ResolveRef,
  errors: string[],
): Field | undefined {
  if (isForcedText(value)) {
    return { key, kind: "text", value: value.text };
  }
  if (isLinkValue(value, currentField)) {
    return buildLinkField(key, value, currentField, resolveRef, errors);
  }
  if (isPlainTextValue(value)) {
    return { key, kind: "text", value: String(value) };
  }
  errors.push(`Field "${key}": use a string, a list of refs, { "text": "..." }, or null.`);
  return undefined;
}

/**
 * Merge a fields map into existing fields. Values:
 * - "text" sets a text field (or, for an existing link field, a comma-separated list of refs)
 * - "@handle" / "[[ref]]" makes a new field a single link; ["@a", "@b"] a multi-link
 * - { text: "..." } forces plain text (e.g. text that starts with @)
 * - null removes the field
 */
export function applyFields(
  existing: Field[],
  input: Record<string, unknown>,
  resolveRef: ResolveRef,
) {
  const fields = existing.map((field) => ({ ...field }));
  const errors: string[] = [];

  for (const [key, value] of Object.entries(input)) {
    const isValidKey = FIELD_KEY_PATTERN.test(key) && !RESERVED_KEYS.includes(key);
    if (!isValidKey) {
      errors.push(invalidKeyMessage(key));
      continue;
    }

    const existingIndex = fields.findIndex((field) => field.key === key);
    const fieldExists = existingIndex >= 0;

    if (value === null) {
      if (fieldExists) {
        fields.splice(existingIndex, 1);
      }
      continue;
    }

    let currentField: Field | undefined;
    if (fieldExists) {
      currentField = fields[existingIndex];
    }

    const newField = fieldFromValue(key, value, currentField, resolveRef, errors);
    if (!newField) {
      continue;
    }

    if (fieldExists) {
      fields[existingIndex] = newField;
    } else {
      fields.push(newField);
    }
  }

  return { fields, errors };
}
