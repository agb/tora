const MODIFIER_KEYS = new Set([
  "Alt",
  "AltGraph",
  "Control",
  "Meta",
  "Shift",
]);

const NAMED_KEYS: Record<string, string> = {
  " ": "Space",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  Backspace: "Backspace",
  Delete: "Delete",
  End: "End",
  Enter: "Return",
  Home: "Home",
  Insert: "Insert",
  PageDown: "PageDown",
  PageUp: "PageUp",
  Tab: "Tab",
  "+": "Plus",
};

const VALID_NAMED_KEYS = new Set(Object.values(NAMED_KEYS));

export interface ShortcutKeyboardEvent {
  altKey: boolean;
  ctrlKey: boolean;
  key: string;
  metaKey: boolean;
  shiftKey: boolean;
}

export type ShortcutCaptureResult =
  | { status: "cancelled" }
  | { status: "pending" }
  | { status: "invalid"; message: string }
  | { status: "captured"; accelerator: string };

function normalizeKey(key: string): string | null {
  if (/^[a-z0-9]$/i.test(key)) {
    return key.toUpperCase();
  }
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/i.test(key)) {
    return key.toUpperCase();
  }
  return NAMED_KEYS[key] ?? null;
}

export function captureShortcut(event: ShortcutKeyboardEvent): ShortcutCaptureResult {
  if (event.key === "Escape") {
    return { status: "cancelled" };
  }
  if (MODIFIER_KEYS.has(event.key)) {
    return { status: "pending" };
  }

  const key = normalizeKey(event.key);
  if (!key) {
    return {
      status: "invalid",
      message: "Use a letter, number, function key, arrow, or navigation key.",
    };
  }

  const modifiers: string[] = [];
  if (event.ctrlKey || event.metaKey) modifiers.push("CmdOrCtrl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (modifiers.length === 0) {
    return {
      status: "invalid",
      message: "Include Ctrl, Command, or Alt in the shortcut.",
    };
  }

  return { status: "captured", accelerator: [...modifiers, key].join("+") };
}

export function isValidShortcutAccelerator(value: string): boolean {
  if (value === "") return true;
  const parts = value.split("+");
  if (parts.length < 2 || parts.some((part) => part.length === 0)) return false;

  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1);
  if (!key || new Set(modifiers).size !== modifiers.length) return false;
  if (!modifiers.every((part) => ["CmdOrCtrl", "Alt", "Shift"].includes(part))) {
    return false;
  }
  return /^[A-Z0-9]$/.test(key) ||
    /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key) ||
    VALID_NAMED_KEYS.has(key);
}

export function formatShortcut(
  accelerator: string,
  platform: "darwin" | "other" = "other"
): string {
  if (!accelerator) return "Disabled";
  return accelerator
    .split("+")
    .map((part) => {
      if (part === "CmdOrCtrl") return platform === "darwin" ? "Command" : "Ctrl";
      if (part === "Return") return "Enter";
      return part;
    })
    .join(" + ");
}
