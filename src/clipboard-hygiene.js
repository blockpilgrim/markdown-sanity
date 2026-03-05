import { invoke } from "@tauri-apps/api/core";

let active = false;

export async function startHygiene() {
  if (active) return;
  active = true;
  await invoke("set_hygiene_active", { active: true });
}

export async function stopHygiene() {
  if (!active) return;
  active = false;
  await invoke("set_hygiene_active", { active: false });
}

export function isRunning() {
  return active;
}
