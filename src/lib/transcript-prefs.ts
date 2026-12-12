export const TRANSCRIPT_AUTOSCROLL_STORAGE_KEY = "depthcasts:transcript-autoscroll";

/**
 * Loads the user's persisted transcript auto-scroll preference.
 * Always defaults to `false` unless the user explicitly turned it on.
 */
export function loadTranscriptAutoScroll(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return false;
    return store.getItem(TRANSCRIPT_AUTOSCROLL_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Persists the user's transcript auto-scroll preference in localStorage.
 */
export function saveTranscriptAutoScroll(
  enabled: boolean,
  storage?: Pick<Storage, "setItem"> | null
): void {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return;
    store.setItem(TRANSCRIPT_AUTOSCROLL_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // ignore storage errors (private browsing / quota)
  }
}
