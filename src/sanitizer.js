/**
 * Local Markdown sanitization pipeline.
 * Pure function — no side effects.
 */

const ARTIFACT_CHARS = /[\u200B\u200C\u200D\uFEFF\u00AD\u2060\u180E]/g;
const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;

function removeArtifacts(text) {
  return text.replace(ARTIFACT_CHARS, "").replace(UNICODE_SPACES, " ");
}

function trimTrailingWhitespace(text) {
  return text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n");
}

function stripLeadingWhitespace(text) {
  const lines = text.split("\n");
  let inCodeFence = false;

  return lines
    .map((line) => {
      const trimmed = line.trimStart();

      // Track code fence boundaries
      if (/^`{3,}|^~{3,}/.test(trimmed)) {
        inCodeFence = !inCodeFence;
        return line;
      }
      if (inCodeFence) return line;

      // Preserve list item indentation (handled by normalizeListIndentation)
      if (/^\s*([-*+]|\d+[.)]) /.test(line)) return line;

      // Preserve blockquotes
      if (/^\s*>/.test(line)) return line;

      return trimmed;
    })
    .join("\n");
}

function normalizeHeadings(text) {
  const lines = text.split("\n");
  const result = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Fix missing space after # in headings: ##Heading → ## Heading
    const headingMatch = line.match(/^(#{1,6})([^\s#])/);
    const fixedLine = headingMatch
      ? headingMatch[1] + " " + line.slice(headingMatch[1].length)
      : line;

    const isHeading = /^#{1,6}\s/.test(fixedLine);

    if (isHeading) {
      // Ensure blank line before heading (unless at start of doc)
      if (result.length > 0 && result[result.length - 1] !== "") {
        result.push("");
      }
      result.push(fixedLine);
      // Ensure blank line after heading
      if (i + 1 < lines.length && lines[i + 1] !== "") {
        result.push("");
      }
    } else {
      result.push(fixedLine);
    }
  }

  return result.join("\n");
}

function normalizeListIndentation(text) {
  const lines = text.split("\n");
  return lines
    .map((line) => {
      const match = line.match(/^(\s*)([-*+]|\d+[.)]) /);
      if (!match) return line;

      const indent = match[1];
      const rest = line.slice(indent.length);
      // Normalize to 2-space indent levels
      const level = Math.round(indent.length / 2);
      return "  ".repeat(level) + rest;
    })
    .join("\n");
}

function fixNumberedLists(text) {
  const lines = text.split("\n");
  const result = [];
  let counter = 0;
  let lastIndent = -1;
  const counters = [0]; // stack of counters per indent level

  for (const line of lines) {
    const match = line.match(/^(\s*)\d+([.)]) (.*)$/);
    if (match) {
      const indent = match[1].length;
      const sep = match[2];
      const content = match[3];
      const level = Math.floor(indent / 2);

      // New or deeper level
      while (counters.length <= level) counters.push(0);
      // Reset deeper counters when returning to a shallower level
      if (level < lastIndent) {
        for (let i = level + 1; i < counters.length; i++) counters[i] = 0;
      }

      counters[level]++;
      lastIndent = level;

      result.push(match[1] + counters[level] + sep + " " + content);
    } else {
      // Reset numbering when we leave a list context
      if (line.trim() === "") {
        lastIndent = -1;
        for (let i = 0; i < counters.length; i++) counters[i] = 0;
      }
      result.push(line);
    }
  }

  return result.join("\n");
}

function collapseBlankLines(text) {
  return text.replace(/\n{3,}/g, "\n\n");
}

function ensureTrailingNewline(text) {
  return text.endsWith("\n") ? text : text + "\n";
}

export function sanitize(text, options = {}) {
  if (!text || !text.trim()) return "";

  let result = text;
  result = removeArtifacts(result);
  result = trimTrailingWhitespace(result);
  result = stripLeadingWhitespace(result);
  result = normalizeHeadings(result);
  result = normalizeListIndentation(result);
  result = fixNumberedLists(result);
  result = collapseBlankLines(result);
  if (options.trailingNewline !== false) {
    result = ensureTrailingNewline(result);
  }
  return result;
}
