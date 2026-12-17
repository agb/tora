import type { ShortcutPortal } from "./ShortcutApproval";
import { SHORTCUT_TEST_MS, ShortcutReport, ShortcutsConfig } from "../core/types/ConfigTypes";

export interface GlobalShortcutBackend {
  register(accelerator: string, callback: () => void): boolean;
  unregisterAll(): void;
  isRegistered(accelerator: string): boolean;
}

export interface GlobalShortcutCallbacks {
  triggerTranslation: () => void;
  toggleMonitoring: () => void;
  toggleWindow: () => void;
}

interface ShortcutDefinition {
  key: keyof ShortcutsConfig;
  label: string;
}

const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  { key: "triggerTranslation", label: "Translate selected text" },
  { key: "toggleMonitoring", label: "Toggle monitoring" },
  { key: "toggleWindow", label: "Show or hide" },
];

function shortcutsEqual(
  left: ShortcutsConfig | null,
  right: ShortcutsConfig
): boolean {
  return left !== null && SHORTCUT_DEFINITIONS.every(
    ({ key }) => left[key] === right[key]
  );
}

export class GlobalShortcutManager {
  private current: ShortcutsConfig | null = null;
  private failures: string[] = [];
  private readonly pending = new Map<keyof ShortcutsConfig, ReturnType<typeof setTimeout>>();

  private testing?: (key: keyof ShortcutsConfig) => void;
  private testTimeout?: ReturnType<typeof setTimeout>;
  private generation = 0;

  public constructor(
    private readonly backend: GlobalShortcutBackend,
    private readonly callbacks: GlobalShortcutCallbacks,
    private readonly debounceMs: number = 100,
    private readonly portal?: ShortcutPortal
  ) {}

  public update(shortcuts: ShortcutsConfig): string[] {
    if (shortcutsEqual(this.current, shortcuts)) {
      return [...this.failures];
    }

    this.generation++;
    this.stopTest();
    this.clearPending();
    this.backend.unregisterAll();
    const failures: string[] = [];

    for (const { key, label } of SHORTCUT_DEFINITIONS) {
      const accelerator = shortcuts[key];
      if (!accelerator) {
        continue;
      }

      try {
        const registered = this.backend.register(
          accelerator,
          this.createDebouncedHandler(key)
        );
        if (!registered) {
          failures.push(label);
        }
      } catch {
        failures.push(label);
      }
    }

    this.current = { ...shortcuts };
    this.failures = failures;
    return [...failures];
  }

  public async report(repair = false): Promise<ShortcutReport> {
    if (repair && this.current) {
      const shortcuts = this.current;
      this.current = null;
      this.update(shortcuts);
    }
    const approval = await this.portal?.check();
    const states: ShortcutReport["states"] = {
      triggerTranslation: "disabled", toggleMonitoring: "disabled", toggleWindow: "disabled",
    };
    for (const { key, label } of SHORTCUT_DEFINITIONS) {
      const accelerator = this.current?.[key];
      if (!accelerator) continue;
      try {
        if (this.failures.includes(label) || !this.backend.isRegistered(accelerator)) {
          states[key] = "unavailable";
        } else {
          states[key] = approval ? approval(accelerator) : "registered";
        }
      } catch {
        states[key] = "unconfirmed";
      }
    }
    return { states, gnome: this.portal?.gnome ?? false };
  }

  public startTest(onPress: (key: keyof ShortcutsConfig) => void): void {
    this.stopTest();
    this.clearPending();
    this.testing = onPress;
    this.testTimeout = setTimeout(() => this.stopTest(), SHORTCUT_TEST_MS);
  }

  public stopTest(): void {
    clearTimeout(this.testTimeout);
    this.testing = undefined;
  }

  public destroy(): void {
    this.generation++;
    this.stopTest();
    this.clearPending();
    this.backend.unregisterAll();
    this.current = null;
    this.failures = [];
  }

  private createDebouncedHandler(key: keyof ShortcutsConfig): () => void {
    const generation = this.generation;
    return () => {
      if (generation !== this.generation) return;
      if (this.testing) {
        this.testing(key);
        return;
      }
      const pending = this.pending.get(key);
      if (pending) {
        clearTimeout(pending);
      }
      this.pending.set(key, setTimeout(() => {
        this.pending.delete(key);
        this.callbacks[key]();
      }, this.debounceMs));
    };
  }

  private clearPending(): void {
    for (const timer of this.pending.values()) {
      clearTimeout(timer);
    }
    this.pending.clear();
  }
}
