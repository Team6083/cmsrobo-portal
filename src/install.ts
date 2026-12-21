// The browser's offer to install the portal as an app. Chromium browsers fire
// `beforeinstallprompt` when the page is installable and not installed; others
// (Safari, Firefox) never do, so there the menu has no install item and people
// use the browser's own Add to Home Screen.
import { useSyncExternalStore } from "react";

/** Chromium's event; not in the DOM typings. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function set(event: BeforeInstallPromptEvent | null) {
  deferred = event;
  for (const listener of listeners) listener();
}

/**
 * Starts listening. Called when this module loads, before React renders,
 * because the browser can fire the event before the menu mounts.
 */
export function listenForInstallPrompt(target: Window = window): void {
  target.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's mini-infobar away; the menu offers the install.
    event.preventDefault();
    set(event as BeforeInstallPromptEvent);
  });
  target.addEventListener("appinstalled", () => set(null));
}

if (typeof window !== "undefined") listenForInstallPrompt();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The pending offer, or null when the browser has none. */
export function useInstallPrompt(): BeforeInstallPromptEvent | null {
  return useSyncExternalStore(
    subscribe,
    () => deferred,
    () => null,
  );
}

/**
 * Shows the browser's install dialog. An event can prompt only once, so it is
 * dropped either way. A refused prompt (say, the click no longer counts as
 * the user's) needs nothing: the browser offers the install again later.
 */
export async function promptInstall(event: BeforeInstallPromptEvent): Promise<void> {
  set(null);
  try {
    await event.prompt();
  } catch {
    // Nothing to undo; see above.
  }
}
