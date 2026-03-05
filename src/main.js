import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { sanitize } from "./sanitizer.js";
import { aiFormat } from "./ai-formatter.js";
import { computeDiffHtml } from "./diff.js";
import { startHygiene, stopHygiene } from "./clipboard-hygiene.js";
import { getSetting, setSetting } from "./settings.js";

// DOM elements
const inputEl = document.getElementById("input");
const outputEl = document.getElementById("output");
const statusEl = document.getElementById("status");
const autoCopyToggle = document.getElementById("auto-copy-toggle");
const smartToggle = document.getElementById("smart-toggle");
const hygieneToggle = document.getElementById("hygiene-toggle");
const hygieneIndicator = document.getElementById("hygiene-indicator");
const viewToggle = document.getElementById("view-toggle");
const settingsBtn = document.getElementById("settings-btn");
const settingsModal = document.getElementById("settings-modal");
const modalClose = document.getElementById("modal-close");
const apiKeyInput = document.getElementById("api-key-input");
const modelSelect = document.getElementById("model-select");
const saveSettingsBtn = document.getElementById("save-settings");
const clearBtn = document.getElementById("clear-btn");
const copyBtn = document.getElementById("copy-btn");

let processing = false;
let debounceTimer = null;

// Diff/view state
let currentCleanText = "";
let currentDiffHtml = "";
let viewMode = "diff";

// Initialize settings from store
async function initSettings() {
  autoCopyToggle.checked = await getSetting("autoCopy");
  smartToggle.checked = await getSetting("smartInference");
  apiKeyInput.value = await getSetting("openRouterApiKey");
  modelSelect.value = await getSetting("inferenceModel");

  const hygieneEnabled = await getSetting("clipboardHygiene");
  hygieneToggle.checked = hygieneEnabled;
  if (hygieneEnabled) {
    await startHygiene();
    hygieneIndicator.hidden = false;
  }

  // Listen for events from Rust
  try {
    const { listen } = await import("@tauri-apps/api/event");
    listen("tray-hygiene-toggle", () => {
      hygieneToggle.checked = !hygieneToggle.checked;
      hygieneToggle.dispatchEvent(new Event("change"));
    });
    listen("window-hidden", () => {
      currentDiffHtml = "";
      outputEl.innerHTML = "";
    });
    listen("window-shown", () => {
      if (inputEl.value.trim() && currentCleanText) {
        currentDiffHtml = computeDiffHtml(inputEl.value, currentCleanText);
        renderOutput();
      }
    });
  } catch {}
}

function setStatus(text, type = "") {
  statusEl.textContent = text;
  statusEl.className = "status" + (type ? ` ${type}` : "");
}

function renderOutput() {
  if (!currentCleanText) {
    outputEl.innerHTML = "";
    return;
  }
  if (viewMode === "diff" && currentDiffHtml) {
    outputEl.innerHTML = currentDiffHtml;
  } else {
    outputEl.textContent = currentCleanText;
  }
}

async function processText(text) {
  if (processing || !text.trim()) return;
  processing = true;

  try {
    setStatus("Sanitizing...", "processing");

    // Step 1: Local sanitize
    let result = sanitize(text);

    // Step 2: Optional AI formatting
    if (smartToggle.checked) {
      const apiKey = await getSetting("openRouterApiKey");
      if (!apiKey) {
        openSettings();
        setStatus("API key required", "error");
        currentCleanText = result;
        currentDiffHtml = computeDiffHtml(text, result);
        renderOutput();
        processing = false;
        return;
      }

      setStatus("AI processing...", "processing");
      const model = await getSetting("inferenceModel");
      const aiResult = await aiFormat(result, apiKey, model);

      if (aiResult) {
        // Step 3: Safety net — sanitize AI output too
        result = sanitize(aiResult);
        setStatus("AI enhanced", "done");
      } else {
        setStatus("AI failed, local only", "error");
      }
    } else {
      setStatus("Done", "done");
    }

    currentCleanText = result;
    currentDiffHtml = computeDiffHtml(text, result);
    renderOutput();

    // Auto-copy if enabled
    if (autoCopyToggle.checked && result.trim()) {
      try {
        await writeText(result);
      } catch {
        // Clipboard write can fail silently
      }
    }
  } catch {
    setStatus("Error", "error");
  } finally {
    processing = false;
    // Clear status after 3 seconds
    setTimeout(() => {
      if (!processing) setStatus("");
    }, 3000);
  }
}

// Paste handler — intercept and process
inputEl.addEventListener("paste", (e) => {
  e.preventDefault();
  const text = e.clipboardData.getData("text/plain");
  inputEl.value = text;
  processText(text);
});

// Debounced manual typing handler
inputEl.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    processText(inputEl.value);
  }, 500);
});

// Toggle persistence
autoCopyToggle.addEventListener("change", () => {
  setSetting("autoCopy", autoCopyToggle.checked);
});

smartToggle.addEventListener("change", async () => {
  const enabled = smartToggle.checked;
  await setSetting("smartInference", enabled);

  // If enabling and no API key, open settings
  if (enabled) {
    const key = await getSetting("openRouterApiKey");
    if (!key) openSettings();
  }

  // Re-process current input if there is any
  if (inputEl.value.trim()) {
    processText(inputEl.value);
  }
});

// View toggle
viewToggle.addEventListener("click", (e) => {
  const btn = e.target.closest(".view-toggle-btn");
  if (!btn) return;
  const view = btn.dataset.view;
  if (view === viewMode) return;

  viewMode = view;
  viewToggle.querySelectorAll(".view-toggle-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  renderOutput();
});

// Clipboard hygiene toggle
hygieneToggle.addEventListener("change", async () => {
  const enabled = hygieneToggle.checked;
  await setSetting("clipboardHygiene", enabled);

  if (enabled) {
    await startHygiene();
    hygieneIndicator.hidden = false;
  } else {
    await stopHygiene();
    hygieneIndicator.hidden = true;
  }
});

// Settings modal
function openSettings() {
  settingsModal.hidden = false;
}

function closeSettings() {
  settingsModal.hidden = true;
}

settingsBtn.addEventListener("click", openSettings);
modalClose.addEventListener("click", closeSettings);

settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) closeSettings();
});

saveSettingsBtn.addEventListener("click", async () => {
  try {
    await setSetting("openRouterApiKey", apiKeyInput.value.trim());
    await setSetting("inferenceModel", modelSelect.value);
  } catch (e) {
    console.error("Failed to save settings:", e);
  }
  closeSettings();
});

// Clear button
clearBtn.addEventListener("click", () => {
  inputEl.value = "";
  currentCleanText = "";
  currentDiffHtml = "";
  renderOutput();
  setStatus("");
});

// Copy button
copyBtn.addEventListener("click", async () => {
  if (currentCleanText.trim()) {
    try {
      await writeText(currentCleanText);
      setStatus("Copied!", "done");
      setTimeout(() => setStatus(""), 2000);
    } catch {
      setStatus("Copy failed", "error");
    }
  }
});

// Keyboard shortcut: Escape closes modal
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !settingsModal.hidden) {
    closeSettings();
  }
});

// Boot — wait for Tauri IPC bridge before calling any plugin APIs
if (window.__TAURI_INTERNALS__) {
  initSettings();
} else {
  const check = setInterval(() => {
    if (window.__TAURI_INTERNALS__) {
      clearInterval(check);
      initSettings();
    }
  }, 10);
}
