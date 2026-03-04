import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { sanitize } from "./sanitizer.js";
import { aiFormat } from "./ai-formatter.js";
import { getSetting, setSetting } from "./settings.js";

// DOM elements
const inputEl = document.getElementById("input");
const outputEl = document.getElementById("output");
const statusEl = document.getElementById("status");
const autoCopyToggle = document.getElementById("auto-copy-toggle");
const smartToggle = document.getElementById("smart-toggle");
const settingsBtn = document.getElementById("settings-btn");
const settingsModal = document.getElementById("settings-modal");
const modalClose = document.getElementById("modal-close");
const apiKeyInput = document.getElementById("api-key-input");
const saveSettingsBtn = document.getElementById("save-settings");
const clearBtn = document.getElementById("clear-btn");
const copyBtn = document.getElementById("copy-btn");

let processing = false;
let debounceTimer = null;

// Initialize settings from store
async function initSettings() {
  autoCopyToggle.checked = await getSetting("autoCopy");
  smartToggle.checked = await getSetting("smartInference");
  apiKeyInput.value = await getSetting("openRouterApiKey");
}

function setStatus(text, type = "") {
  statusEl.textContent = text;
  statusEl.className = "status" + (type ? ` ${type}` : "");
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
        outputEl.value = result;
        processing = false;
        return;
      }

      setStatus("AI processing...", "processing");
      const aiResult = await aiFormat(result, apiKey);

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

    outputEl.value = result;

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
  await setSetting("openRouterApiKey", apiKeyInput.value.trim());
  closeSettings();
});

// Clear button
clearBtn.addEventListener("click", () => {
  inputEl.value = "";
  outputEl.value = "";
  setStatus("");
});

// Copy button
copyBtn.addEventListener("click", async () => {
  if (outputEl.value.trim()) {
    try {
      await writeText(outputEl.value);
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

// Boot
initSettings();
