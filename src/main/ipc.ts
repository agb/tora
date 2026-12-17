import {
  app,
  BrowserWindow,
  ipcMain,
  IpcMainInvokeEvent,
} from "electron";
import { ConfigManager } from "../core/ConfigManager";
import {
  AppConfig,
  ShortcutConfigKey,
  ShortcutMutationResult,
} from "../core/types/ConfigTypes";
import { isValidShortcutAccelerator } from "../core/ShortcutAccelerator";
import { KEY_NAMES, validKeyChanges } from "../core/ProviderKeys";
import type { GlobalShortcutManager } from "./GlobalShortcutManager";
import type { ProviderProcess } from "./ProviderProcess";
import { validateAppConfig } from "../utils/ConfigValidator";
import { ClipboardMonitor } from "../services/ClipboardMonitor";

export interface IpcHandlerDependencies {
  shortcuts: GlobalShortcutManager;
  providers: Pick<ProviderProcess, "status" | "update">;
  getMainWindow: () => BrowserWindow | null;
  getSettingsWindow: () => BrowserWindow | null;
  createSettingsWindow: () => BrowserWindow;
  getClipboardMonitor: () => ClipboardMonitor | null;
  onConfigUpdated: (config: AppConfig) => string[];
  triggerTranslation: (text: string) => void;
  triggerSelectionTranslation: () => Promise<boolean>;
}

function assertSender(
  event: IpcMainInvokeEvent,
  allowedWindows: Array<BrowserWindow | null>
): void {
  const senderWindow = BrowserWindow.fromWebContents(event.sender);
  if (!senderWindow || event.senderFrame !== event.sender.mainFrame || !allowedWindows.some((window) => window === senderWindow)) {
    throw new Error("IPC request rejected");
  }
}

export function setupIpcHandlers(deps: IpcHandlerDependencies): void {
  const mainAndSettings = (): Array<BrowserWindow | null> => [
    deps.getMainWindow(),
    deps.getSettingsWindow(),
  ];

  ipcMain.handle("config:get", (event) => {
    assertSender(event, mainAndSettings());
    return ConfigManager.getInstance().getConfig();
  });

  ipcMain.handle("keys:status", (event) => {
    assertSender(event, [deps.getSettingsWindow()]);
    return deps.providers.status();
  });

  ipcMain.handle("config:update", async (event, payload: unknown, changes: unknown = {}) => {
    assertSender(event, [deps.getSettingsWindow()]);
    if (!validateAppConfig(payload) || !validKeyChanges(changes)) {
      throw new Error("Invalid configuration payload");
    }
    await deps.providers.update(changes);
    ConfigManager.getInstance().updateConfig(payload);
    const config = ConfigManager.getInstance().getConfig();
    const shortcutFailures = deps.onConfigUpdated(config);
    return { config, shortcutFailures };
  });

  ipcMain.handle("config:reset", async (event) => {
    assertSender(event, [deps.getSettingsWindow()]);
    await deps.providers.update(Object.fromEntries(KEY_NAMES.map(name => [name, null])));
    ConfigManager.getInstance().resetToDefaults();
    const config = ConfigManager.getInstance().getConfig();
    const shortcutFailures = deps.onConfigUpdated(config);
    return { config, shortcutFailures };
  });

  ipcMain.handle("shortcut:status", event => {
    assertSender(event, [deps.getSettingsWindow()]);
    return deps.shortcuts.report();
  });

  ipcMain.handle("shortcut:repair", event => {
    assertSender(event, [deps.getSettingsWindow()]);
    return deps.shortcuts.report(true);
  });

  ipcMain.handle("shortcut:test", (event, enabled: unknown) => {
    assertSender(event, [deps.getSettingsWindow()]);
    if (typeof enabled !== "boolean") throw new Error("Invalid shortcut test");
    if (!enabled) return deps.shortcuts.stopTest();
    const sender = event.sender;
    deps.shortcuts.startTest(key => {
      if (!sender.isDestroyed()) sender.send("shortcut-received", key);
    });
  });

  ipcMain.handle("shortcut:update", (event, payload: unknown): ShortcutMutationResult => {
    assertSender(event, mainAndSettings());
    const manager = ConfigManager.getInstance();
    const current = manager.getConfig();
    if (!isShortcutUpdate(payload)) {
      return { config: current, success: false, error: "Invalid shortcut." };
    }
    if (!isValidShortcutAccelerator(payload.value) || payload.value.length === 0) {
      return {
        config: current,
        success: false,
        error: "Use a supported shortcut with Ctrl, Command, or Alt.",
      };
    }

    const duplicateKey = (Object.keys(current.shortcuts) as ShortcutConfigKey[])
      .find((key) => key !== payload.key && current.shortcuts[key] === payload.value);
    if (duplicateKey) {
      return {
        config: current,
        success: false,
        error: "That shortcut is already used by another action.",
      };
    }

    manager.updateConfig({
      shortcuts: { ...current.shortcuts, [payload.key]: payload.value },
    });
    const next = manager.getConfig();
    const failures = deps.onConfigUpdated(next);
    if (failures.length > 0) {
      manager.updateConfig({ shortcuts: current.shortcuts });
      deps.onConfigUpdated(manager.getConfig());
      return {
        config: manager.getConfig(),
        success: false,
        error: "The operating system could not register that shortcut.",
      };
    }

    return { config: next, success: true };
  });

  const setMonitoringEnabled = (enabled: boolean): void => {
    const manager = ConfigManager.getInstance();
    manager.updateConfig({
      clipboard: { ...manager.getConfig().clipboard, enabled },
    });
    deps.onConfigUpdated(manager.getConfig());
  };

  ipcMain.handle("clipboard:get-status", (event) => {
    assertSender(event, [deps.getMainWindow()]);
    return { isRunning: deps.getClipboardMonitor()?.isRunning() ?? false };
  });

  ipcMain.handle("clipboard:toggle", (event) => {
    assertSender(event, [deps.getMainWindow()]);
    const enabled = !(deps.getClipboardMonitor()?.isRunning() ?? false);
    setMonitoringEnabled(enabled);
    return { isRunning: enabled };
  });

  ipcMain.handle("window:hide", (event) => {
    assertSender(event, [deps.getMainWindow()]);
    deps.getMainWindow()?.hide();
    return { success: true };
  });

  ipcMain.handle("window:open-settings", (event) => {
    assertSender(event, [deps.getMainWindow()]);
    deps.createSettingsWindow();
    return { success: true };
  });

  ipcMain.handle("window:close-settings", (event) => {
    assertSender(event, [deps.getSettingsWindow()]);
    const window = deps.getSettingsWindow();
    setTimeout(() => window?.close(), 0);
    return { success: true };
  });

  if (!app.isPackaged && process.env.NODE_ENV === "test" && process.env.TORA_DATA_DIR) {
    ipcMain.handle("test:update-config", (event, payload: unknown) => {
      assertSender(event, [deps.getMainWindow()]);
      if (!validateAppConfig(payload)) {
        throw new Error("Invalid configuration payload");
      }
      ConfigManager.getInstance().updateConfig(payload);
      const config = ConfigManager.getInstance().getConfig();
      const shortcutFailures = deps.onConfigUpdated(config);
      return { config, shortcutFailures };
    });

    ipcMain.handle("test:trigger-translation", (event, payload: unknown) => {
      assertSender(event, [deps.getMainWindow()]);
      const maxLength = ConfigManager.getInstance().getConfig().clipboard.maxTextLength;
      if (typeof payload !== "string" || payload.length === 0 || payload.length > maxLength) {
        throw new Error("Invalid test translation payload");
      }
      deps.triggerTranslation(payload);
      return { success: true };
    });

    ipcMain.handle("test:trigger-selection-translation", async (event) => {
      assertSender(event, [deps.getMainWindow()]);
      return { success: await deps.triggerSelectionTranslation() };
    });
  }
}

function isShortcutUpdate(
  payload: unknown
): payload is { key: ShortcutConfigKey; value: string } {
  if (typeof payload !== "object" || payload === null) return false;
  const value = payload as Record<string, unknown>;
  return ["triggerTranslation", "toggleMonitoring", "toggleWindow"].includes(
    String(value.key)
  ) && typeof value.value === "string" && value.value.length <= 128;
}
