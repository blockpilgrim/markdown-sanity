import { LazyStore } from "@tauri-apps/plugin-store";

const store = new LazyStore("settings.json");

const DEFAULTS = {
  autoCopy: true,
  smartInference: false,
  openRouterApiKey: "",
  inferenceModel: "free",
  clipboardHygiene: false,
};

export async function getSetting(key) {
  const val = await store.get(key);
  return val ?? DEFAULTS[key];
}

export async function setSetting(key, value) {
  await store.set(key, value);
  await store.save();
}

export async function getAllSettings() {
  return {
    autoCopy: await getSetting("autoCopy"),
    smartInference: await getSetting("smartInference"),
    openRouterApiKey: await getSetting("openRouterApiKey"),
    inferenceModel: await getSetting("inferenceModel"),
  };
}
