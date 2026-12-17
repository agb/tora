/**
 * ToraText - Main Electron Process
 * Handles application lifecycle, window management, and system tray
 */

import {
  app,
  BrowserWindow,
  Menu,
  globalShortcut,
  nativeTheme,
  MenuItemConstructorOptions,
  clipboard,
  ipcMain,
  Notification,
  screen,
  dialog,
} from "electron";
import * as path from "path";
import { TrayManager } from "./TrayManager";
import { setupIpcHandlers } from "./ipc";
import { ConfigManager } from "../core/ConfigManager";
import { ClipboardMonitor } from "../services/ClipboardMonitor";
import { createClipboardSequenceReader } from "../services/ClipboardSequenceReader";
import { ConfiguredTextProcessor } from "../services/ConfiguredTextProcessor";
import { DoubleCopyDetector } from "../services/DoubleCopyDetector";
import { FocusTargetManager } from "./FocusTargetManager";
import { copySelectionFromForegroundApplication } from "./InputAutomation";
import { captureSelectedText } from "../services/SelectionCapture";
import { readLinuxPrimarySelection } from "./LinuxSelection";
import { PopupResultData, PopupViewState } from "../core/types/PopupTypes";
import { AppConfig } from "../core/types/ConfigTypes";
import { ProviderProcess, takeProviderEnvironment } from "./ProviderProcess";
import { logger, LogLevel } from "../utils/logger";
import {
  configureLinuxShortcutPortal,
  DEVELOPMENT_LINUX_DESKTOP_ID,
  ensureDevelopmentDesktopEntry,
  PRODUCTION_LINUX_DESKTOP_ID,
} from "./LinuxDesktopIntegration";
import { shortcutPortal } from "./ShortcutApproval";
import { GlobalShortcutManager } from "./GlobalShortcutManager";
import { revealWindow, toggleWindowVisibility } from "./WindowVisibility";

let providerEnvironment = takeProviderEnvironment(process.env);

const desktopId = app.isPackaged
  ? PRODUCTION_LINUX_DESKTOP_ID
  : DEVELOPMENT_LINUX_DESKTOP_ID;
if (process.platform === "linux") {
  configureLinuxShortcutPortal(app, desktopId);

  if (!app.isPackaged && process.env.NODE_ENV !== "test") {
    try {
      const result = ensureDevelopmentDesktopEntry({
        appPath: app.getAppPath(),
        executablePath: process.execPath,
        iconPath: path.join(app.getAppPath(), "assets", "icon.svg"),
        dataHome: process.env.XDG_DATA_HOME,
        desktopId,
      });
      if (result.changed) {
        logger.info("Wayland development desktop identity installed", {
          path: result.filePath,
        });
      }
    } catch (error) {
      logger.warn("Could not install the Wayland development desktop identity", {
        error,
      });
    }
  }
}

// Keep references to prevent garbage collection
let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let popupWindow: BrowserWindow | null = null;
let trayManager: TrayManager | null = null;
let clipboardMonitor: ClipboardMonitor | null = null;
let providers: ProviderProcess;
const focusTargetManager = new FocusTargetManager(app.getAppPath());
const doubleCopyDetector = new DoubleCopyDetector();
let currentPopupState: PopupViewState | null = null;
let isQuitting = false;
let shortcutManager: GlobalShortcutManager | null = null;
const clipboardSequenceReader = createClipboardSequenceReader();

function getRendererPath(fileName: string): string {
  return path.join(app.getAppPath(), "dist", "renderer", fileName);
}

function hardenRendererWindow(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
}

async function getOrCreateMainWindow(): Promise<BrowserWindow> {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow;
  }
  return createMainWindow();
}

async function showMainWindow(): Promise<void> {
  const window = await getOrCreateMainWindow();
  revealWindow(window);
}

async function toggleMainWindow(): Promise<void> {
  const window = await getOrCreateMainWindow();
  toggleWindowVisibility(window);
}

// Translation lock - prevent multiple simultaneous translations
// Only one translation can run at a time - new requests are rejected if one is in progress
let isTranslating: boolean = false;
let isApplying = false;

// Single instance lock
if (process.env.TORA_DATA_DIR) {
  app.setPath("userData", process.env.TORA_DATA_DIR);
}
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    void showMainWindow().catch((error) => {
      logger.error("Failed to show the main window for a second instance", { error });
    });
  });
}

/**
 * Create the main application window
 */
async function createMainWindow(): Promise<BrowserWindow> {
  mainWindow = new BrowserWindow({
    width: 500,
    height: 400,
    minWidth: 400,
    minHeight: 300,
    show: false,
    frame: true,
    autoHideMenuBar: true,
    backgroundColor: "#000000",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  hardenRendererWindow(mainWindow);

  // Load the renderer
  const htmlPath = getRendererPath("index.html");
  console.log("Loading HTML from:", htmlPath);

  mainWindow.webContents.on("preload-error", (_event, preloadPath, error) => {
    console.error("Main preload failed:", preloadPath, error);
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error("Main renderer exited:", details);
  });

  // Show window when ready
  mainWindow.once("ready-to-show", () => {
    // Start minimized to tray if configured
    const config = ConfigManager.getInstance().getConfig();
    if (config.preferences.startMinimized) {
      mainWindow?.hide();
    } else {
      mainWindow?.show();
    }
  });

  // Minimize to tray instead of closing
  mainWindow.on("close", (event) => {
    const config = ConfigManager.getInstance().getConfig();
    if (config.preferences.minimizeToTray && !isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadFile(htmlPath).catch((error) => {
    console.error("Failed to load main renderer:", error);
    throw error;
  });

  return mainWindow;
}

function createPopupWindow(initialState: PopupViewState): void {
  // Close existing popup if any
  if (popupWindow && !popupWindow.isDestroyed()) {
    popupWindow.close();
  }

  // Get cursor position
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const workArea = display.workArea;

  const popupWidth = 420;
  const popupHeight = 300;
  let x = Math.min(cursorPoint.x + 12, workArea.x + workArea.width - popupWidth);
  let y = Math.min(cursorPoint.y + 12, workArea.y + workArea.height - popupHeight);
  x = Math.max(workArea.x, x);
  y = Math.max(workArea.y, y);

  currentPopupState = initialState;

  // Create BrowserWindow
  const createdPopup = new BrowserWindow({
    width: popupWidth,
    height: popupHeight,
    x,
    y,
    frame: false,
    backgroundColor: "#000000",
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    minWidth: 360,
    minHeight: 240,
    maxWidth: 720,
    maxHeight: 720,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, "popupPreload.js"),
    },
  });
  popupWindow = createdPopup;
  hardenRendererWindow(createdPopup);

  createdPopup.once("ready-to-show", () => {
    if (!createdPopup.isDestroyed() && popupWindow === createdPopup) {
      if (currentPopupState?.status === "loading") {
        createdPopup.showInactive();
      } else {
        createdPopup.show();
        createdPopup.focus();
      }
    }
  });

  // Load HTML file
  const htmlPath = getRendererPath("popup.html");
  createdPopup.loadFile(htmlPath).catch((error) => {
    console.error("Failed to load popup renderer:", error);
  });

  createdPopup.on("closed", () => {
    if (popupWindow === createdPopup) {
      popupWindow = null;
      currentPopupState = null;
      focusTargetManager.release();
    }
  });
}

function publishPopupState(state: PopupViewState): void {
  if (!popupWindow || popupWindow.isDestroyed()) {
    return;
  }

  currentPopupState = state;
  popupWindow.webContents.send("popup:state", state);
  if (state.status !== "loading" && popupWindow.isVisible()) {
    popupWindow.show();
    popupWindow.focus();
  }
}

function showSelectionCaptureError(): void {
  const message = "Select text in the active app, then press the translation shortcut again.";
  createPopupWindow({ status: "error", original: "", message });
  mainWindow?.webContents.send("processing-error", message);
}

async function translateCurrentSelection(): Promise<boolean> {
  try {
    const selection = await captureSelectedText({
      clipboard,
      copySelection: copySelectionFromForegroundApplication,
      platform: process.platform,
      readPrimarySelection: readLinuxPrimarySelection,
      readClipboardSequence: clipboardSequenceReader,
    });
    if (!selection.success) {
      showSelectionCaptureError();
      return false;
    }
    startTranslation(selection.text);
    return true;
  } catch (error) {
    logger.error("Failed to capture selected text", { error });
    showSelectionCaptureError();
    return false;
  }
}

/**
 * Handle double Ctrl+C detection
 * Called when clipboard content changes
 */
function handleClipboardChange(newText: string): void {
  if (!ConfigManager.getInstance().getConfig().clipboard.autoProcess) {
    return;
  }

  // CRITICAL: Ignore ALL clipboard changes during translation to prevent loops
  if (isTranslating) {
    return;
  }

  const trimmedText = newText.trim();

  // Skip empty text
  if (trimmedText.length === 0) {
    return;
  }

  if (doubleCopyDetector.observe(trimmedText)) {
    console.log("Double-copy detected; starting translation");
    startTranslation(trimmedText);
  }
}

/**
 * Start translation - ensures only one translation runs at a time
 */
function startTranslation(text: string): void {
  if (isTranslating || isApplying) {
    console.log("⏸️ Translation already in progress, ignoring new request");
    return;
  }

  triggerTranslation(text).catch((error) => {
    logger.error("Translation failed");
    const config = ConfigManager.getInstance().getConfig();
    if (config.preferences.showNotifications && Notification.isSupported()) {
      new Notification({
        title: "Translation Error",
        body: error instanceof Error ? error.message : String(error),
      }).show();
    }
  });
}

/**
 * Trigger translation
 */
async function triggerTranslation(text: string): Promise<void> {
  if (isTranslating) {
    return;
  }

  isTranslating = true;

  try {
    const config = ConfigManager.getInstance().getConfig();
    trayManager?.updateStatus("processing");
    mainWindow?.webContents.send("processing-started");

    const skipReason = ConfiguredTextProcessor.getSkipReason(config, text);
    if (skipReason) {
      mainWindow?.webContents.send("processing-complete", {
        original: text,
        processed: text,
        action: "skipped",
        detectedLanguage: "unknown",
        targetLanguage: config.targetLanguage,
        timestamp: Date.now(),
      });
      trayManager?.updateStatus(clipboardMonitor?.isRunning() ? "active" : "idle");
      return;
    }

    if (popupWindow && !popupWindow.isDestroyed()) {
      const previousPopup = popupWindow;
      popupWindow = null;
      currentPopupState = null;
      previousPopup.close();
      focusTargetManager.release();
    }
    const canApply = await focusTargetManager.capture(text);
    createPopupWindow({ status: "loading", original: text });

    const result = await providers.process(config, text);
    if (result.action === "skipped") {
      trayManager?.updateStatus(clipboardMonitor?.isRunning() ? "active" : "idle");
      mainWindow?.webContents.send("processing-complete", {
        original: text,
        processed: text,
        action: "skipped",
        detectedLanguage: result.detectedLanguage,
        targetLanguage: config.targetLanguage,
        timestamp: Date.now(),
      });
      popupWindow?.close();
      return;
    }

    if (result.action === "unchanged") {
      throw new Error(result.reason || "Text could not be processed");
    }

    const popupResult: PopupResultData = {
      canApply,
      original: text,
      processed: result.processedText,
      action: result.action,
      sourceLanguage: result.detectedLanguage,
      targetLanguage: config.targetLanguage,
    };
    publishPopupState({ status: "success", result: popupResult });
    mainWindow?.webContents.send("processing-complete", {
      original: text,
      processed: result.processedText,
      action: result.action,
      detectedLanguage: result.detectedLanguage,
      targetLanguage: config.targetLanguage,
      timestamp: Date.now(),
    });
    trayManager?.updateStatus(clipboardMonitor?.isRunning() ? "active" : "idle");

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    publishPopupState({ status: "error", original: text, message: errorMessage });
    mainWindow?.webContents.send("processing-error", errorMessage);
    trayManager?.updateStatus("error");
    throw error;
  } finally {
    isTranslating = false;
  }
}

/**
 * Create settings window
 */
function createSettingsWindow(): BrowserWindow {
  if (settingsWindow) {
    settingsWindow.focus();
    return settingsWindow;
  }

  settingsWindow = new BrowserWindow({
    width: 640,
    height: 720,
    minWidth: 500,
    minHeight: 560,
    parent: mainWindow || undefined,
    modal: false,
    show: false,
    frame: true,
    autoHideMenuBar: true,
    backgroundColor: "#000000",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  hardenRendererWindow(settingsWindow);

  settingsWindow.loadFile(getRendererPath("settings.html")).catch((error) => {
    console.error("Failed to load settings renderer:", error);
  });

  settingsWindow.once("ready-to-show", () => {
    settingsWindow?.show();
  });

  settingsWindow.on("closed", () => {
    shortcutManager?.stopTest();
    settingsWindow = null;
  });

  return settingsWindow;
}

/**
 * Create application menu
 */
function createAppMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        {
          label: "Settings",
          accelerator: "CmdOrCtrl+,",
          click: () => createSettingsWindow(),
        },
        { type: "separator" },
        {
          label: "Quit",
          accelerator: "CmdOrCtrl+Q",
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "About ToraText",
          click: () => {
            dialog.showMessageBox({
              type: "info",
              title: "About ToraText",
              message: `ToraText v${app.getVersion()}`,
              detail:
                "Free desktop translation and grammar checking. Your API provider may charge for usage.",
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createGlobalShortcutManager(): GlobalShortcutManager {
  return new GlobalShortcutManager(globalShortcut, {
    triggerTranslation: () => {
      void translateCurrentSelection();
    },
    toggleMonitoring: () => {
      setMonitoringEnabled(!(clipboardMonitor?.isRunning() ?? false));
    },
    toggleWindow: () => {
      void toggleMainWindow().catch((error) => {
        logger.error("Failed to toggle the main window", { error });
      });
    },
  }, 100, shortcutPortal(desktopId, app.commandLine.getSwitchValue("ozone-platform")));
}

function setMonitoringEnabled(enabled: boolean): void {
  const manager = ConfigManager.getInstance();
  manager.updateConfig({ clipboard: { ...manager.getConfig().clipboard, enabled } });
  applyRuntimeConfig(manager.getConfig());
}

function applyRuntimeConfig(config: AppConfig): string[] {
  doubleCopyDetector.reset();
  logger.setLevel(config.preferences.logLevel as LogLevel);

  if (
    app.isPackaged &&
    process.env.NODE_ENV !== "test" &&
    (process.platform === "win32" || process.platform === "darwin")
  ) {
    app.setLoginItemSettings({ openAtLogin: config.preferences.startOnBoot });
  }

  clipboardMonitor?.updateConfig({
    pollingInterval: config.clipboard.pollingInterval,
    debounceDelay: 0,
    autoProcess: config.clipboard.autoProcess,
    minTextLength: config.clipboard.minTextLength,
    maxTextLength: config.clipboard.maxTextLength,
  });

  if (config.clipboard.enabled && !clipboardMonitor?.isRunning()) {
    clipboardMonitor?.start();
  } else if (!config.clipboard.enabled && clipboardMonitor?.isRunning()) {
    clipboardMonitor?.stop();
  }

  const isMonitoring = clipboardMonitor?.isRunning() ?? false;
  trayManager?.setMonitoring(isMonitoring);
  const shortcutFailures = shortcutManager?.update(config.shortcuts) ?? [];
  mainWindow?.webContents.send("clipboard-status-changed", isMonitoring);
  mainWindow?.webContents.send("config-changed", config);
  settingsWindow?.webContents.send("config-changed", config);
  return shortcutFailures;
}

/**
 * Initialize services
 */
async function initializeServices(): Promise<void> {
  // Initialize ConfigManager
  const config = ConfigManager.getInstance().getConfig();

  console.log("Creating ClipboardMonitor (clipboard polling enabled)...");
  clipboardMonitor = new ClipboardMonitor(
    {
      pollingInterval: config.clipboard.pollingInterval,
      debounceDelay: 0,
      autoProcess: config.clipboard.autoProcess,
      minTextLength: config.clipboard.minTextLength,
      maxTextLength: config.clipboard.maxTextLength,
    },
    // Read function using Electron clipboard
    async () => {
      return clipboard.readText();
    },
    // Write function using Electron clipboard
    async (text: string) => {
      await clipboard.writeText(text);
    },
    clipboardSequenceReader
  );
  clipboardMonitor.onChange(({ newContent }) => {
    if (newContent.text) {
      handleClipboardChange(newContent.text);
    }
  });

  if (config.clipboard.enabled) {
    clipboardMonitor.start();
  }
}

/**
 * Application ready handler
 */
if (gotTheLock) {
app.whenReady().then(async () => {
  console.log("App ready, initializing...");
  nativeTheme.themeSource = "dark";
  shortcutManager = createGlobalShortcutManager();

  providers = new ProviderProcess();
  try {
    const manager = ConfigManager.getInstance();
    await providers.initialize(manager.getConfigDir(), providerEnvironment);
    providerEnvironment = {};
    await manager.migrateKeys(keys => providers.update(keys, true));
  } catch {
    dialog.showErrorBox("Secure storage unavailable",
      "ToraText could not prepare the provider process or move existing keys. Check your system keyring and settings file, then restart. Any unmigrated keys remain in the original file.");
    app.quit();
    return;
  }
  await initializeServices();
  console.log("Services initialized");

  // Register IPC before loading the renderer so its first API calls cannot race startup.
  setupIpcHandlers({
    providers,
    shortcuts: shortcutManager,
    getMainWindow: () => mainWindow,
    getSettingsWindow: () => settingsWindow,
    createSettingsWindow,
    getClipboardMonitor: () => clipboardMonitor,
    onConfigUpdated: applyRuntimeConfig,
    triggerTranslation: startTranslation,
    triggerSelectionTranslation: translateCurrentSelection,
  });

  // Create main window
  await createMainWindow();
  console.log("Main window created");

  // Create system tray
  trayManager = new TrayManager({
    onShowWindow: () => {
      void showMainWindow().catch((error) => {
        logger.error("Failed to show the main window from the tray", { error });
      });
    },
    onHideWindow: () => {
      mainWindow?.hide();
    },
    onOpenSettings: () => {
      createSettingsWindow();
    },
    onToggleMonitoring: (enabled: boolean) => {
      setMonitoringEnabled(enabled);
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });
  trayManager.setMonitoring(clipboardMonitor?.isRunning() ?? false);

  // Create application menu
  createAppMenu();

  // Apply every live preference now that windows and tray are available.
  applyRuntimeConfig(ConfigManager.getInstance().getConfig());

  const assertPopupSender = (senderId: number): void => {
    if (
      !popupWindow ||
      popupWindow.isDestroyed() ||
      popupWindow.webContents.id !== senderId
    ) {
      throw new Error("Popup IPC request rejected");
    }
  };

  const validatePopupText = (text: unknown): string => {
    const maxTextLength = ConfigManager.getInstance().getConfig().clipboard.maxTextLength;
    if (
      typeof text !== "string" ||
      text.length === 0 ||
      text.length > maxTextLength ||
      currentPopupState?.status !== "success" ||
      text !== currentPopupState.result.processed
    ) {
      throw new Error("Invalid popup text payload");
    }
    return text;
  };

  const writeClipboardText = async (text: string): Promise<void> => {
    if (clipboardMonitor) {
      await clipboardMonitor.write(text);
    } else {
      clipboard.writeText(text);
    }
  };

  ipcMain.handle("popup:get-state", (event) => {
    assertPopupSender(event.sender.id);
    return currentPopupState;
  });

  ipcMain.handle("popup:copy", async (event, payload: unknown) => {
    assertPopupSender(event.sender.id);
    const text = validatePopupText(payload);
    await writeClipboardText(text);
    return { success: true };
  });

  ipcMain.handle("popup:accept", async (event, payload: unknown) => {
    assertPopupSender(event.sender.id);
    const text = validatePopupText(payload);
    if (currentPopupState?.status !== "success" || !currentPopupState.result.canApply) {
      return { success: false, error: "This selection can only be copied." };
    }
    if (isApplying) {
      return { success: false, error: "Apply is already in progress." };
    }
    isApplying = true;
    const acceptedPopup = popupWindow;
    try {
      acceptedPopup?.hide();
      const focusRestored = await focusTargetManager.restore();
      let pasted = false;
      if (focusRestored && acceptedPopup === popupWindow && !acceptedPopup?.isDestroyed()) {
        await new Promise(resolve => setTimeout(resolve, 100));
        const previousClipboard = clipboard.readText();
        await writeClipboardText(text);
        pasted = await focusTargetManager.paste();
        if (!pasted && clipboard.readText() === text) await writeClipboardText(previousClipboard);
      }

      if (!pasted) {
        if (acceptedPopup === popupWindow && !acceptedPopup?.isDestroyed()) {
          currentPopupState.result.canApply = false;
          acceptedPopup?.show();
          acceptedPopup?.focus();
        }
        return {
          success: false,
          error: "The selection is no longer editable. Use Copy instead.",
        };
      }

      focusTargetManager.release();
      setTimeout(() => acceptedPopup?.close(), 50);
      return { success: true };
    } finally {
      isApplying = false;
    }
  });

  ipcMain.handle("popup:close", async (event) => {
    assertPopupSender(event.sender.id);
    const closingPopup = popupWindow;
    closingPopup?.hide();
    await focusTargetManager.restore();
    focusTargetManager.release();
    setTimeout(() => closingPopup?.close(), 100);
    return { success: true };
  });

}).catch((error) => {
  console.error("Application initialization failed:", error);
  app.quit();
});
}

// Don't quit when all windows are closed - keep running in tray
app.on("window-all-closed", () => {
  // Do nothing - app will continue running in system tray
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("activate", () => {
  void showMainWindow().catch((error) => {
    logger.error("Failed to show the main window on activation", { error });
  });
});

// Cleanup on quit
app.on("will-quit", () => {
  providers?.stop();
  shortcutManager?.destroy();
  shortcutManager = null;
  clipboardMonitor?.stop();
  trayManager?.destroy();
});
