import type { KeyChanges, KeyStatus } from "../core/ProviderKeys";
import { contextBridge, ipcRenderer, IpcRendererEvent } from "electron";
import {
  AppConfig,
  ConfigMutationResult,
  ShortcutConfigKey,
  ShortcutMutationResult,
  ShortcutReport,
} from "../core/types/ConfigTypes";

export interface ProcessingCompletePayload {
  original: string;
  processed: string;
  action: "translated" | "corrected" | "skipped";
  detectedLanguage: string;
  targetLanguage: string;
  timestamp: number;
}

interface RendererEventPayloads {
  "clipboard-status-changed": boolean;
  "processing-started": undefined;
  "processing-complete": ProcessingCompletePayload;
  "processing-error": string;
  "config-changed": AppConfig;
  "shortcut-received": ShortcutConfigKey;
}

type RendererEventChannel = keyof RendererEventPayloads;

export interface ToraTextAPI {
  config: {
    get: () => Promise<AppConfig>;
    keyStatus: () => Promise<KeyStatus>;
    update: (config: AppConfig, changes?: KeyChanges) => Promise<ConfigMutationResult>;
    reset: () => Promise<ConfigMutationResult>;
  };
  shortcuts: {
    status: () => Promise<ShortcutReport>;
    repair: () => Promise<ShortcutReport>;
    test: (enabled: boolean) => Promise<void>;
    update: (
      key: ShortcutConfigKey,
      value: string
    ) => Promise<ShortcutMutationResult>;
  };
  clipboard: {
    getStatus: () => Promise<{ isRunning: boolean }>;
    toggle: () => Promise<{ isRunning: boolean }>;
  };
  window: {
    hide: () => Promise<{ success: boolean }>;
    openSettings: () => Promise<{ success: boolean }>;
    closeSettings: () => Promise<{ success: boolean }>;
  };
  testing?: {
    triggerTranslation: (text: string) => Promise<{ success: boolean }>;
    triggerSelectionTranslation: () => Promise<{ success: boolean }>;
    updateConfig: (config: AppConfig) => Promise<ConfigMutationResult>;
  };
  on: <Channel extends RendererEventChannel>(
    channel: Channel,
    callback: (payload: RendererEventPayloads[Channel]) => void
  ) => () => void;
}

const validChannels = new Set<RendererEventChannel>([
  "clipboard-status-changed",
  "processing-started",
  "processing-complete",
  "processing-error",
  "config-changed",
  "shortcut-received",
]);

const api: ToraTextAPI = {
  config: {
    get: () => ipcRenderer.invoke("config:get") as Promise<AppConfig>,
    keyStatus: () => ipcRenderer.invoke("keys:status") as Promise<KeyStatus>,
    update: (config, changes) =>
      ipcRenderer.invoke("config:update", config, changes) as Promise<ConfigMutationResult>,
    reset: () => ipcRenderer.invoke("config:reset") as Promise<ConfigMutationResult>,
  },
  shortcuts: {
    status: () => ipcRenderer.invoke("shortcut:status"),
    repair: () => ipcRenderer.invoke("shortcut:repair"),
    test: (enabled) => ipcRenderer.invoke("shortcut:test", enabled),
    update: (key, value) =>
      ipcRenderer.invoke("shortcut:update", { key, value }) as Promise<ShortcutMutationResult>,
  },
  clipboard: {
    getStatus: () => ipcRenderer.invoke("clipboard:get-status"),
    toggle: () => ipcRenderer.invoke("clipboard:toggle"),
  },
  window: {
    hide: () => ipcRenderer.invoke("window:hide"),
    openSettings: () => ipcRenderer.invoke("window:open-settings"),
    closeSettings: () => ipcRenderer.invoke("window:close-settings"),
  },
  ...(process.env.NODE_ENV === "test" ? {
    testing: {
      triggerTranslation: (text: string) =>
        ipcRenderer.invoke("test:trigger-translation", text),
      triggerSelectionTranslation: () =>
        ipcRenderer.invoke("test:trigger-selection-translation"),
      updateConfig: (config: AppConfig) =>
        ipcRenderer.invoke("test:update-config", config) as Promise<ConfigMutationResult>,
    },
  } : {}),
  on: (channel, callback) => {
    if (!validChannels.has(channel)) {
      return () => undefined;
    }
    const subscription = (
      _event: IpcRendererEvent,
      payload: RendererEventPayloads[typeof channel]
    ) => callback(payload);
    ipcRenderer.on(channel, subscription);
    return () => ipcRenderer.removeListener(channel, subscription);
  },
};

contextBridge.exposeInMainWorld("toratext", api);

declare global {
  interface Window {
    toratext: ToraTextAPI;
  }
}
