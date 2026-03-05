import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { sanitize } from "./sanitizer.js";

let intervalId = null;
let lastWrittenContent = null;
let lastSeenContent = null;

const POLL_FAST = 2000;
const POLL_SLOW = 5000;
let currentRate = POLL_FAST;

async function poll() {
  try {
    const text = await readText();
    if (!text || !text.trim()) return;

    // Skip if we just wrote this content (prevents infinite loop)
    if (text === lastWrittenContent) return;

    // Skip if we already processed this exact content
    if (text === lastSeenContent) return;

    lastSeenContent = text;

    const cleaned = sanitize(text, { trailingNewline: false });

    // Only write back if sanitization actually changed something
    if (cleaned !== text) {
      lastWrittenContent = cleaned;
      lastSeenContent = cleaned;
      await writeText(cleaned);
    }
  } catch {
    // Clipboard read/write can fail silently
  }
}

function resetInterval(rate) {
  if (rate === currentRate) return;
  currentRate = rate;
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = setInterval(poll, currentRate);
  }
}

function onVisibilityChange() {
  resetInterval(document.hidden ? POLL_SLOW : POLL_FAST);
}

export function startHygiene() {
  if (intervalId) return;
  lastWrittenContent = null;
  lastSeenContent = null;
  currentRate = document.hidden ? POLL_SLOW : POLL_FAST;
  intervalId = setInterval(poll, currentRate);
  document.addEventListener("visibilitychange", onVisibilityChange);
}

export function stopHygiene() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  document.removeEventListener("visibilitychange", onVisibilityChange);
  lastWrittenContent = null;
  lastSeenContent = null;
  currentRate = POLL_FAST;
}

export function isRunning() {
  return intervalId !== null;
}
