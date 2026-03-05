import { diffWords } from "diff";

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function computeDiffHtml(original, sanitized) {
  const changes = diffWords(original, sanitized);
  let html = "";

  for (const part of changes) {
    const escaped = escapeHtml(part.value);
    if (part.removed) {
      html += `<span class="diff-remove">${escaped}</span>`;
    } else if (part.added) {
      html += `<span class="diff-add">${escaped}</span>`;
    } else {
      html += escaped;
    }
  }

  return html;
}
