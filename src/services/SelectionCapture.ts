export interface SelectionClipboard {
  readText(type?: "clipboard" | "selection"): string;
}

export interface SelectionCaptureDependencies {
  clipboard: SelectionClipboard;
  copySelection: () => Promise<boolean>;
  platform: string;
  readPrimarySelection?: () => Promise<string>;
  readClipboardSequence?: () => number | undefined;
  wait?: (milliseconds: number) => Promise<void>;
}

export type SelectionCaptureResult =
  | { success: true; text: string }
  | { success: false; reason: "copy-failed" | "no-selection" };

const waitFor = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * Capture only text selected at the time of the explicit shortcut gesture.
 * The normal clipboard is deliberately not used as a Linux fallback because
 * it may contain unrelated, stale text.
 */
export async function captureSelectedText(
  dependencies: SelectionCaptureDependencies
): Promise<SelectionCaptureResult> {
  const { clipboard, platform } = dependencies;

  if (platform === "linux") {
    const electronSelection = clipboard.readText("selection").trim();
    const text = electronSelection ||
      (await dependencies.readPrimarySelection?.())?.trim() || "";
    return text
      ? { success: true, text }
      : { success: false, reason: "no-selection" };
  }

  const beforeText = clipboard.readText().trim();
  const beforeSequence = dependencies.readClipboardSequence?.();
  if (!await dependencies.copySelection()) {
    return { success: false, reason: "copy-failed" };
  }

  const pause = dependencies.wait ?? waitFor;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await pause(25);
    const text = clipboard.readText().trim();
    const sequence = dependencies.readClipboardSequence?.();
    const sequenceChanged = beforeSequence !== undefined &&
      sequence !== undefined && sequence !== beforeSequence;
    if (text && (sequenceChanged || text !== beforeText)) {
      return { success: true, text };
    }
  }

  return { success: false, reason: "no-selection" };
}
