import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ElectronApplication,
  Page,
  _electron as electron,
  expect,
  test,
} from "@playwright/test";

interface ProviderRequest {
  credential: string;
  body: string;
  url: string;
}

let electronApp: ElectronApplication;
let mainWindow: Page;
let dataDir: string;
let mockServer: Server;
let mockEndpoint: string;
let originalClipboard = "";
let releaseSlowResult: (() => void) | null = null;
const providerRequests: ProviderRequest[] = [];
const sampleText = "La reunión se ha trasladado al viernes por la mañana.";
const sampleTranslation = "The meeting has been moved to Friday morning.";

test.beforeAll(async () => {
  mockServer = createServer((request, response) => {
    let requestBody = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      requestBody += chunk;
    });
    request.on("end", () => {
      providerRequests.push({
        credential: String(request.headers.authorization ?? request.headers["x-api-key"] ??
          request.headers["x-goog-api-key"] ?? ""),
        body: requestBody,
        url: request.url || "",
      });

      const finish = () => {
        if (requestBody.includes("PROVIDER_FAIL")) {
          response.writeHead(401, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ error: { message: requestBody, key: request.headers.authorization } }));
          return;
        }

        const content = requestBody.includes("LONG_RTL")
          ? `${"مرحبا بكم في اختبار النص الطويل. ".repeat(40)}\n${"سطر إضافي. ".repeat(30)}`
          : requestBody.includes(sampleText) ? sampleTranslation : "Yerel test çevirisi.";
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({
          choices: [{ message: { role: "assistant", content } }],
          content: [{ type: "text", text: content }],
          candidates: [{ content: { parts: [{ text: content }] } }],
          data: { translations: [{ translatedText: content }] },
        }));
      };

      if (requestBody.includes(sampleText)) {
        releaseSlowResult = finish;
      } else {
        finish();
      }
    });
  });
  await new Promise<void>((resolveListen) => {
    mockServer.listen(0, "127.0.0.1", resolveListen);
  });
  const address = mockServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not start the local provider transport");
  }
  mockEndpoint = `http://127.0.0.1:${address.port}/`;

  dataDir = mkdtempSync(join(tmpdir(), "tora-e2e-"));
  writeFileSync(join(dataDir, "app.config.json"), JSON.stringify({
    translationService: { provider: "chatgpt", apiKeys: { google: "local-cloud-key" } },
  }), { mode: 0o600 });
  await launch();
  originalClipboard = await electronApp.evaluate(({ clipboard }) => clipboard.readText());
});

async function launch(): Promise<void> {
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;

  electronApp = await electron.launch({
    args: process.platform === "linux"
      ? [resolve(process.cwd()), "--no-sandbox", "--disable-gpu", "--ozone-platform=x11", "--force-renderer-accessibility"]
      : [resolve(process.cwd()), "--force-renderer-accessibility"],
    env: {
      ...environment,
      NODE_ENV: "test",
      TORA_DATA_DIR: dataDir,
      TORA_TEST_ENDPOINT: mockEndpoint,
      OPENAI_API_KEY: "env-openai-key",
      DEEPSEEK_API_KEY: "env-deepseek-key",
    },
  });
  mainWindow = await electronApp.firstWindow();
}

test.afterEach(() => {
  releaseSlowResult?.();
  releaseSlowResult = null;
});

test.afterAll(async () => {
  if (electronApp) {
    await electronApp.evaluate(
      ({ clipboard }, text) => clipboard.writeText(text),
      originalClipboard
    );
  }
  await electronApp?.close();
  if (dataDir) {
    const { systemVault } = await import("../../src/services/ProviderVault");
    const { KEY_NAMES } = await import("../../src/core/ProviderKeys");
    systemVault(dataDir).update(Object.fromEntries(KEY_NAMES.map(name => [name, null])));
  }
  await new Promise<void>((resolveClose, rejectClose) => {
    mockServer?.close((error) => error ? rejectClose(error) : resolveClose());
  });
  if (dataDir) {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

async function writeClipboard(text: string): Promise<void> {
  await electronApp.evaluate(({ clipboard }, value) => clipboard.writeText(value), text);
}

async function readClipboard(): Promise<string> {
  return electronApp.evaluate(({ clipboard }) => clipboard.readText());
}

async function writePrimarySelection(text: string): Promise<void> {
  await electronApp.evaluate(
    ({ clipboard }, value) => clipboard.writeText(value, "selection"),
    text
  );
}

async function closeWithEscape(page: Page): Promise<void> {
  const closed = page.waitForEvent("close");
  try {
    await page.keyboard.press("Escape");
  } catch (error) {
    if (!page.isClosed()) {
      throw error;
    }
  }
  await closed;
}

async function configureLocalProvider(
  provider: "chatgpt" | "deepseek" | "gemini" | "anthropic" | "google" = "deepseek",
  targetLanguage = "tr",
): Promise<void> {
  await mainWindow.evaluate(async ({ provider, targetLanguage }) => {
    const config = await window.toratext.config.get();
    if (!window.toratext.testing) {
      throw new Error("Test configuration bridge is unavailable");
    }
    await window.toratext.testing.updateConfig({
      ...config,
      targetLanguage,
      translationService: {
        ...config.translationService,
        provider,
        enabled: true,
      },
      grammarService: { ...config.grammarService, enabled: false },
      clipboard: { ...config.clipboard, enabled: true, autoProcess: true },
    });
  }, { provider, targetLanguage });
}

async function setZoomFactor(page: Page, factor: number): Promise<void> {
  const title = await page.title();
  await electronApp.evaluate(
    ({ BrowserWindow }, value) => {
      const window = BrowserWindow.getAllWindows().find(
        (candidate) => candidate.webContents.getTitle() === value.title
      );
      if (!window) throw new Error(`Window not found: ${value.title}`);
      window.webContents.setZoomFactor(value.factor);
    },
    { title, factor }
  );
}

async function triggerTranslation(text: string): Promise<Page> {
  await mainWindow.bringToFront();
  await writeClipboard(text);
  const popupPromise = electronApp.waitForEvent("window");
  await mainWindow.evaluate(async (value) => {
    if (!window.toratext.testing) {
      throw new Error("Test translation bridge is unavailable");
    }
    await window.toratext.testing.triggerTranslation(value);
  }, text);
  return popupPromise;
}

test("loads the black minimal dashboard through the packaged entry path", async () => {
  await expect(mainWindow.getByText("TORA", { exact: true })).toBeVisible();
  await expect(mainWindow.getByRole("heading", { name: "Watching" })).toBeVisible();

  const background = await mainWindow.evaluate(
    () => getComputedStyle(document.body).backgroundColor
  );
  expect(background).toBe("rgb(0, 0, 0)");
  await expect(mainWindow.getByText("Select text in any app, then press this shortcut."))
    .toBeVisible();
  await expect(mainWindow.getByRole("button", { name: "Translation shortcut" }))
    .toContainText("Ctrl + Alt + C");

  if (process.platform === "linux") {
    await expect(mainWindow).toHaveScreenshot("dashboard.png");
  }
});

test("isolates the dashboard renderer from Node.js", async () => {
  const preferences = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) =>
      window.webContents.getLastWebPreferences()
    )
  );

  expect(preferences).toHaveLength(1);
  expect(preferences[0].nodeIntegration).toBe(false);
  expect(preferences[0].contextIsolation).toBe(true);
  expect(preferences[0].sandbox).toBe(true);
  expect(await mainWindow.evaluate(() => typeof window.require)).toBe("undefined");

  const dashboardConfig = await mainWindow.evaluate(() => window.toratext.config.get());
  expect(dashboardConfig.translationService).toEqual({ provider: "chatgpt", enabled: true });
  expect(await mainWindow.evaluate(() => window.toratext.config.keyStatus().then(
    () => false, () => true
  ))).toBe(true);
  expect(await electronApp.evaluate(({ app }) =>
    app.getAppMetrics().some(entry => entry.name === "ToraText providers" && entry.pid !== process.pid)
  )).toBe(true);
});

test("persists settings, rejects invalid config, and applies provider changes live", async () => {
  await mainWindow.getByRole("switch", { name: "Clipboard monitoring" }).click();
  await expect(mainWindow.getByRole("heading", { name: "Off" })).toBeVisible();

  let config = await mainWindow.evaluate(() => window.toratext.config.get());
  expect(config.clipboard.enabled).toBe(false);

  const settingsWindowPromise = electronApp.waitForEvent("window");
  await mainWindow.getByRole("button", { name: "Settings" }).click();
  const settingsWindow = await settingsWindowPromise;
  await expect(settingsWindow.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(await settingsWindow.evaluate(() => typeof window.require)).toBe("undefined");

  expect(await settingsWindow.evaluate(() => window.toratext.config.keyStatus())).toEqual({
    openai: "environment", deepseek: "environment", google: "saved",
  });
  await expect(settingsWindow.getByLabel("API key")).toHaveAttribute("placeholder", "Using environment key");
  await expect(settingsWindow.getByText("Registered", { exact: true })).toHaveCount(3);
  expect(await mainWindow.evaluate(() => window.toratext.shortcuts.repair().then(
    () => false, () => true
  ))).toBe(true);
  if (process.platform === "linux") {
    await expect(settingsWindow).toHaveScreenshot("settings.png", {
      maxDiffPixelRatio: 0.01,
    });
    await settingsWindow.getByRole("heading", { name: "Shortcuts" }).scrollIntoViewIfNeeded();
    await expect(settingsWindow).toHaveScreenshot("settings-shortcuts.png");
  }

  await expect(settingsWindow.getByRole("button", { name: "Translate selected text" }))
    .toContainText("Ctrl + Alt + C");
  await expect(settingsWindow.getByRole("button", { name: "Toggle monitoring" }))
    .toContainText("Ctrl + Alt + M");
  await expect(settingsWindow.getByRole("button", { name: "Show or hide" }))
    .toContainText("Ctrl + Alt + W");

  await electronApp.evaluate(({ globalShortcut }) => globalShortcut.unregister("CmdOrCtrl+Alt+M"));
  await expect(settingsWindow.getByText("Not registered", { exact: true })).toBeVisible({ timeout: 7000 });
  await settingsWindow.getByRole("button", { name: "Repair" }).click();
  await expect(settingsWindow.getByText("Registered", { exact: true })).toHaveCount(3);
  expect(await electronApp.evaluate(({ globalShortcut }) =>
    globalShortcut.isRegistered("CmdOrCtrl+Alt+M")
  )).toBe(true);
  await settingsWindow.getByRole("button", { name: "Test", exact: true }).click();
  await expect(settingsWindow.getByText(/Registered · Waiting/)).toHaveCount(3);
  await settingsWindow.getByRole("button", { name: "Stop test" }).click();

  await settingsWindow.getByLabel("API key").fill("openai-key");
  await settingsWindow.getByLabel("Provider").selectOption("deepseek");
  await expect(settingsWindow.getByLabel("API key")).toHaveValue("");
  await settingsWindow.getByLabel("API key").fill("local-deepseek-key");
  const target = settingsWindow.getByLabel("Target language");
  await expect(target.getByRole("option")).toHaveCount(10);
  await target.selectOption("en");
  await settingsWindow.getByRole("button", { name: "Save", exact: true }).click();
  await expect(settingsWindow.getByText("Saved", { exact: true })).toBeVisible();

  const settingsConfig = await settingsWindow.evaluate(() => window.toratext.config.get());
  expect(settingsConfig.translationService).toEqual({ provider: "deepseek", enabled: true });
  await expect(settingsWindow.getByLabel("API key")).toHaveValue("");
  await expect(settingsWindow.getByLabel("API key")).toHaveAttribute("placeholder", "Saved in system keyring");
  expect(await settingsWindow.evaluate(() => window.toratext.config.keyStatus())).toEqual({
    openai: "saved", deepseek: "saved", google: "saved",
  });
  const disk = readFileSync(join(dataDir, "app.config.json"), "utf8");
  expect(/apiKey|openai-key|deepseek-key|cloud-key/.test(disk)).toBe(false);

  config = await mainWindow.evaluate(() => window.toratext.config.get());
  expect(config.targetLanguage).toBe("en");
  expect(JSON.parse(disk)).toMatchObject({ targetLanguage: "en" });
  if (process.platform === "linux") {
    const translationSettings = settingsWindow.locator("form section").filter({
      has: settingsWindow.getByRole("heading", { name: "Translation", exact: true }),
    });
    await expect(translationSettings).toHaveScreenshot("translation-settings.png", {
      maxDiffPixelRatio: 0.01,
    });
  }
  expect(config.clipboard.enabled).toBe(false);
  expect(config).toEqual(settingsConfig);

  expect(await settingsWindow.evaluate(async () => {
    const current = await window.toratext.config.get();
    const injected = { ...current, translationService: {
      ...current.translationService, endpoint: "https://example.invalid",
    } };
    return window.toratext.config.update(injected).then(() => false, () => true);
  })).toBe(true);

  const translateShortcut = settingsWindow.getByRole("button", {
    name: "Translate selected text",
  });
  await translateShortcut.click();
  await translateShortcut.press("Control+Alt+9");
  await expect(translateShortcut).toContainText("Ctrl + Alt + 9");

  const monitorShortcut = settingsWindow.getByRole("button", { name: "Toggle monitoring" });
  await monitorShortcut.click();
  await monitorShortcut.press("Control+Alt+9");
  await expect(settingsWindow.getByText("That shortcut is already used by another action."))
    .toBeVisible();
  await expect(monitorShortcut).toContainText("Ctrl + Alt + M");
  await monitorShortcut.click();
  await monitorShortcut.press("Control+Alt+8");
  await expect(monitorShortcut).toContainText("Ctrl + Alt + 8");

  const forbiddenUpdateError = await mainWindow.evaluate(async () => {
    const current = await window.toratext.config.get();
    try {
      await window.toratext.config.update(current);
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(forbiddenUpdateError).toContain("IPC request rejected");

  const invalidUpdateError = await mainWindow.evaluate(async () => {
    const current = await window.toratext.config.get();
    if (!window.toratext.testing) throw new Error("Test bridge unavailable");
    try {
      await window.toratext.testing.updateConfig({
        ...current,
        clipboard: { ...current.clipboard, maxTextLength: -1 },
      });
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(invalidUpdateError).toContain("Invalid configuration payload");

  await settingsWindow.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => settingsWindow.isClosed()).toBe(true);

  const dashboardShortcut = mainWindow.getByRole("button", { name: "Translation shortcut" });
  await expect(dashboardShortcut).toContainText("Ctrl + Alt + 9");
  await dashboardShortcut.click();
  await dashboardShortcut.press("Control+Alt+C");
  await expect(dashboardShortcut).toContainText("Ctrl + Alt + C");
});

test("translates the complete Linux primary selection instead of stale clipboard text", async () => {
  test.skip(process.platform !== "linux", "Linux primary selection contract");
  await configureLocalProvider();
  const selectedText = [
    "The first selected sentence must be included.",
    "The second selected sentence must also be included.",
    "The final selected sentence proves the full selection reached the provider.",
  ].join(" ");
  await writeClipboard("Stale clipboard content that must never reach the provider.");
  await writePrimarySelection(selectedText);
  const requestsBefore = providerRequests.length;
  const popupPromise = electronApp.waitForEvent("window");
  const result = await mainWindow.evaluate(async () => {
    if (!window.toratext.testing) throw new Error("Test bridge unavailable");
    return window.toratext.testing.triggerSelectionTranslation();
  });
  expect(result.success).toBe(true);
  const popup = await popupPromise;
  await expect(popup.getByText("Yerel test çevirisi.")).toBeVisible();
  expect(providerRequests).toHaveLength(requestsBefore + 1);
  expect(providerRequests.at(-1)?.body).toContain(selectedText);
  expect(providerRequests.at(-1)?.body).not.toContain("Stale clipboard content");
  await closeWithEscape(popup);

  await writePrimarySelection("");
  const requestsBeforeFailure = providerRequests.length;
  const errorPopupPromise = electronApp.waitForEvent("window");
  const failedResult = await mainWindow.evaluate(async () => {
    if (!window.toratext.testing) throw new Error("Test bridge unavailable");
    return window.toratext.testing.triggerSelectionTranslation();
  });
  expect(failedResult.success).toBe(false);
  const errorPopup = await errorPopupPromise;
  await expect(errorPopup.getByRole("alert")).toContainText(
    "Select text in the active app"
  );
  expect(providerRequests).toHaveLength(requestsBeforeFailure);
  await closeWithEscape(errorPopup);
});

test("skips single copies, URLs, and code before contacting a provider", async () => {
  await configureLocalProvider();
  const requestsBefore = providerRequests.length;

  await writeClipboard("This ordinary single copy must not be translated.");
  await mainWindow.waitForTimeout(1_000);
  expect(providerRequests).toHaveLength(requestsBefore);

  for (const text of [
    "https://example.com/private/path",
    "function privateHandler() { return secretValue; }",
  ]) {
    await mainWindow.bringToFront();
    await writeClipboard(text);
    await mainWindow.evaluate(async (value) => {
      if (!window.toratext.testing) throw new Error("Test bridge unavailable");
      await window.toratext.testing.triggerTranslation(value);
    }, text);
    await mainWindow.waitForTimeout(500);
  }

  expect(providerRequests).toHaveLength(requestsBefore);
  expect(electronApp.windows()).toHaveLength(1);
});

test("shows one typed popup and completes loading, Copy, Close, and error states", async () => {
  await configureLocalProvider("deepseek", "en");
  const requestsBefore = providerRequests.length;
  const activitiesBefore = await mainWindow.locator(".activity-list li").count();

  const popup = await triggerTranslation(sampleText);
  await expect(popup.getByRole("status")).toHaveText("Preparing result…");
  await expect.poll(() => releaseSlowResult !== null).toBe(true);
  releaseSlowResult?.();
  releaseSlowResult = null;
  await expect(popup.getByText(sampleTranslation)).toBeVisible();
  await expect(popup.getByText("ES → EN", { exact: true })).toBeVisible();
  expect(providerRequests).toHaveLength(requestsBefore + 1);
  expect(electronApp.windows()).toHaveLength(2);
  expect(await popup.evaluate(() => typeof window.require)).toBe("undefined");

  const windowContract = await electronApp.evaluate(({ BrowserWindow, screen }) => {
    const current = BrowserWindow.getAllWindows().find(
      (window) => window.webContents.getTitle() === "TORA"
    );
    if (!current) throw new Error("Popup window not found");
    const bounds = current.getBounds();
    return {
      bounds,
      preferences: current.webContents.getLastWebPreferences(),
      workArea: screen.getDisplayMatching(bounds).workArea,
    };
  });
  expect(windowContract.preferences.nodeIntegration).toBe(false);
  expect(windowContract.preferences.contextIsolation).toBe(true);
  expect(windowContract.preferences.sandbox).toBe(true);
  expect(windowContract.bounds.x).toBeGreaterThanOrEqual(windowContract.workArea.x);
  expect(windowContract.bounds.y).toBeGreaterThanOrEqual(windowContract.workArea.y);
  expect(windowContract.bounds.x + windowContract.bounds.width).toBeLessThanOrEqual(
    windowContract.workArea.x + windowContract.workArea.width
  );
  expect(windowContract.bounds.y + windowContract.bounds.height).toBeLessThanOrEqual(
    windowContract.workArea.y + windowContract.workArea.height
  );

  const preferences = await popup.evaluate(() => ({
    direction: document.querySelector(".result-text")?.getAttribute("dir"),
    background: getComputedStyle(document.body).backgroundColor,
  }));
  expect(preferences).toEqual({ direction: "auto", background: "rgb(0, 0, 0)" });
  await expect(mainWindow.locator(".activity-list li")).toHaveCount(activitiesBefore + 1);

  if (process.platform === "linux") {
    await expect(popup).toHaveScreenshot("popup.png", {
      maxDiffPixelRatio: 0.01,
    });
  }

  const rejectedPayload = await popup.evaluate(async () => {
    try {
      await window.toraPopup.copy("tampered renderer payload");
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(rejectedPayload).toContain("Invalid popup text payload");

  await popup.bringToFront();
  await popup.keyboard.press("Tab");
  await expect(popup.getByRole("button", { name: "Close" })).toBeFocused();
  await popup.keyboard.press("Tab");
  await expect(popup.getByRole("button", { name: "Apply" })).toHaveCount(0);
  expect(await popup.evaluate(async () => {
    const state = await window.toraPopup.getState();
    if (state?.status !== "success") return false;
    return !(await window.toraPopup.accept(state.result.processed)).success;
  })).toBe(true);
  await expect(popup.getByRole("button", { name: "Copy", exact: true })).toBeFocused();

  await popup.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await readClipboard()).toBe(sampleTranslation);
  await closeWithEscape(popup);

  await configureLocalProvider();
  const cancelText = "This result is cancelled and must leave the source clipboard intact.";
  const cancelPopup = await triggerTranslation(cancelText);
  await expect(cancelPopup.getByText("Yerel test çevirisi.")).toBeVisible();
  await closeWithEscape(cancelPopup);
  expect(await readClipboard()).toBe(cancelText);

  const errorPopup = await triggerTranslation(
    "PROVIDER_FAIL exercises the deterministic provider error path."
  );
  await expect(errorPopup.getByRole("alert")).toContainText("Invalid DeepSeek API key", {
    timeout: 15_000,
  });
  await expect(mainWindow.getByRole("heading", { name: "Error" })).toBeVisible();
  await errorPopup.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => errorPopup.isClosed()).toBe(true);

  expect(providerRequests.some((request) =>
    ["Bearer local-deepseek-key", "Bearer env-deepseek-key"].includes(request.credential)
  )).toBe(true);
});

test("keeps long RTL output scrollable and fully represented", async () => {
  await configureLocalProvider();
  const popup = await triggerTranslation(
    "LONG_RTL is a sufficiently long sentence used for deterministic layout validation."
  );
  const result = popup.locator(".result-text");
  await expect(result).toContainText("مرحبا بكم");
  expect(await result.getAttribute("dir")).toBe("auto");

  const dimensions = await popup.locator(".translation").evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
  await closeWithEscape(popup);
});

test("keeps every black-minimal surface usable at 200% zoom", async () => {
  await mainWindow.bringToFront();
  await setZoomFactor(mainWindow, 2);
  await expect(mainWindow.getByRole("button", { name: "Settings" })).toBeVisible();
  await expect(mainWindow.getByRole("switch", { name: "Clipboard monitoring" })).toBeVisible();
  expect(await mainWindow.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await mainWindow.evaluate(() => document.documentElement.clientWidth)
  );
  await setZoomFactor(mainWindow, 1);

  await mainWindow.getByRole("button", { name: "Settings" }).click();
  await expect.poll(() => electronApp.windows().some(
    (window) => window.url().endsWith("settings.html")
  )).toBe(true);
  const settingsWindow = electronApp.windows().find(
    (window) => window.url().endsWith("settings.html")
  );
  if (!settingsWindow) throw new Error("Settings window not found");
  await expect(settingsWindow).toHaveTitle("Tora Settings");
  await setZoomFactor(settingsWindow, 2);
  const saveButton = settingsWindow.getByRole("button", { name: "Save", exact: true });
  await saveButton.scrollIntoViewIfNeeded();
  await expect(saveButton).toBeVisible();
  expect(await settingsWindow.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await settingsWindow.evaluate(() => document.documentElement.clientWidth)
  );
  await setZoomFactor(settingsWindow, 1);
  await settingsWindow.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => settingsWindow.isClosed()).toBe(true);

  await configureLocalProvider();
  const popup = await triggerTranslation(
    "This sentence verifies the popup remains operable at two hundred percent zoom."
  );
  await expect(popup.getByText("Yerel test çevirisi.")).toBeVisible();
  await setZoomFactor(popup, 2);
  await expect(popup.getByRole("button", { name: "Apply" })).toHaveCount(0);
  await expect(popup.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await popup.keyboard.press("Enter");
  await expect(popup.getByRole("button", { name: "Copied" })).toBeVisible();
  await closeWithEscape(popup);
});

test("renders the website from the shared black-only token system", async () => {
  const websiteWindowPromise = electronApp.waitForEvent("window");
  await electronApp.evaluate(
    async ({ BrowserWindow }, htmlPath) => {
      const window = new BrowserWindow({
        width: 1280,
        height: 800,
        show: false,
        backgroundColor: "#000000",
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      await window.loadFile(htmlPath);
      window.show();
    },
    resolve(process.cwd(), "website/index.html")
  );
  const website = await websiteWindowPromise;
  await website.setViewportSize({ width: 1279, height: 771 });
  await expect(website.getByRole("heading", { level: 1 })).toContainText("Translate");
  const downloads = "https://github.com/agb/tora/releases/latest/download/";
  for (const [system, file] of [["Windows", "ToraText-Setup-x64.exe"], ["Ubuntu", "tora-text-amd64.deb"]]) {
    await expect(website.getByRole("link", { name: new RegExp(system) })).toHaveAttribute("href", downloads + file);
  }
  expect(await website.evaluate(() => typeof window.require)).toBe("undefined");
  expect(await website.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
    "rgb(0, 0, 0)"
  );

  if (process.platform === "linux") {
    await expect(website).toHaveScreenshot("website.png", {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  }

  await setZoomFactor(website, 2);
  await expect(website.getByRole("link", { name: "Download", exact: true })).toBeVisible();
  expect(await website.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await website.evaluate(() => document.documentElement.clientWidth)
  );
  await website.close();
});

test("routes Turkish grammar checks to the selected model", async () => {
  await configureLocalProvider();
  await mainWindow.evaluate(async () => {
    const config = await window.toratext.config.get();
    await window.toratext.testing?.updateConfig({
      ...config, grammarService: { ...config.grammarService, enabled: true },
    });
  });
  const before = providerRequests.length;
  const popup = await triggerTranslation("Türkçe yazdığım bu cümlenin yazımını düzeltebilir misiniz?");
  await expect(popup.getByRole("button", { name: "Copy" })).toBeVisible();
  const state = await popup.evaluate(() => window.toraPopup.getState());
  expect(state?.status === "success" && state.result.action === "corrected").toBe(true);
  expect(providerRequests.length).toBe(before + 1);
  expect(providerRequests[before].body.includes("Correct only spelling")).toBe(true);
  await closeWithEscape(popup);
});

if (process.platform === "win32" || process.env.TORA_TEST_X11 === "1") {
  test("offers Apply only for a writable field with the same selection", async () => {
    await configureLocalProvider("chatgpt");
    const created = electronApp.waitForEvent("window");
    await electronApp.evaluate(async ({ BrowserWindow }) => {
      const source = new BrowserWindow({
        width: 500, height: 300,
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      await source.loadURL("data:text/html,<p></p><input><textarea readonly></textarea><textarea></textarea>");
      source.show();
      source.focus();
    });
    const browser = await created;
    const text = "An example sentence that should be translated.";
    for (const selector of ["p", "textarea[readonly]", "input", "textarea:last-child"]) {
      await browser.bringToFront();
      const field = browser.locator(selector);
      await field.evaluate((element, value) => {
        if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
          element.value = value;
          element.focus();
          element.select();
        } else {
          element.textContent = value;
          window.getSelection()?.selectAllChildren(element);
        }
      }, text);
      await browser.waitForTimeout(200);
      const opened = electronApp.waitForEvent("window");
      await mainWindow.evaluate(value => window.toratext.testing?.triggerTranslation(value), text);
      const popup = await opened;
      await expect(popup.getByRole("button", { name: "Copy" })).toBeVisible();
      const apply = popup.getByRole("button", { name: "Apply" });
      if (selector === "p" || selector === "textarea[readonly]") {
        await expect(apply).toHaveCount(0);
        await closeWithEscape(popup);
        continue;
      }
      await expect(apply).toBeVisible();
      if (selector === "input") {
        await apply.click();
        await expect.poll(() => popup.isClosed()).toBe(true);
        await expect(field).toHaveValue("Yerel test çevirisi.");
      } else {
        await field.evaluate(element => { (element as HTMLTextAreaElement).value = "Updated"; });
        await apply.click();
        await expect(popup.getByRole("alert")).toContainText("Use Copy instead");
        await expect(apply).toHaveCount(0);
        await expect(field).toHaveValue("Updated");
        await closeWithEscape(popup);
      }
    }
    await browser.close();
  });
}

test("restores the captured Windows target and preserves clipboard on focus failure", async () => {
  test.skip(process.platform !== "win32", "Windows native clipboard and focus integration");
  await configureLocalProvider("chatgpt");

  const sourceWindowPromise = electronApp.waitForEvent("window");
  await electronApp.evaluate(async ({ BrowserWindow }) => {
    const source = new BrowserWindow({
      width: 420,
      height: 220,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    await source.loadURL(
      "data:text/html,<textarea aria-label='Source editor' autofocus style='width:95vw;height:80vh'></textarea>"
    );
    source.show();
    source.focus();
  });
  const sourceWindow = await sourceWindowPromise;
  const sourceEditor = sourceWindow.getByLabel("Source editor");
  await sourceEditor.focus();

  const popupPromise = electronApp.waitForEvent("window");
  const sourceText = "This Windows source sentence must return to its captured editor.";
  await sourceEditor.fill(sourceText);
  await sourceEditor.selectText();
  await writeClipboard(sourceText);
  await mainWindow.waitForTimeout(120);
  await writeClipboard(sourceText);
  const popup = await popupPromise;
  await expect(popup.getByText("Yerel test çevirisi.")).toBeVisible();

  const wrongWindowPromise = electronApp.waitForEvent("window");
  await electronApp.evaluate(async ({ BrowserWindow }) => {
    const wrong = new BrowserWindow({
      width: 420,
      height: 220,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    await wrong.loadURL(
      "data:text/html,<textarea aria-label='Wrong editor' autofocus style='width:95vw;height:80vh'></textarea>"
    );
    wrong.show();
    wrong.focus();
  });
  const wrongWindow = await wrongWindowPromise;
  const wrongEditor = wrongWindow.getByLabel("Wrong editor");
  await wrongEditor.focus();

  await popup.getByRole("button", { name: "Apply" }).focus();
  await popup.keyboard.press("Enter");
  await expect.poll(() => popup.isClosed()).toBe(true);
  await expect(sourceEditor).toHaveValue("Yerel test çevirisi.");
  await expect(wrongEditor).toHaveValue("");
  expect(await readClipboard()).toBe("Yerel test çevirisi.");
  await wrongWindow.close();
  await sourceWindow.close();

  const closedTargetPromise = electronApp.waitForEvent("window");
  await electronApp.evaluate(async ({ BrowserWindow }) => {
    const target = new BrowserWindow({ width: 320, height: 180 });
    await target.loadURL("data:text/html,<textarea autofocus></textarea>");
    target.show();
    target.focus();
  });
  const closedTarget = await closedTargetPromise;
  const failurePopupPromise = electronApp.waitForEvent("window");
  const failureText = "This source disappears before Apply and must remain on the clipboard.";
  await closedTarget.locator("textarea").fill(failureText);
  await closedTarget.locator("textarea").selectText();
  await writeClipboard(failureText);
  await mainWindow.waitForTimeout(120);
  await writeClipboard(failureText);
  const failurePopup = await failurePopupPromise;
  await expect(failurePopup.getByText("Yerel test çevirisi.")).toBeVisible();
  await closedTarget.close();

  await failurePopup.getByRole("button", { name: "Apply" }).click();
  await expect(failurePopup.getByRole("alert")).toContainText(
    "Use Copy instead"
  );
  await expect(failurePopup.getByRole("button", { name: "Apply" })).toHaveCount(0);
  expect(await readClipboard()).toBe(failureText);
  expect(failurePopup.isClosed()).toBe(false);
  await failurePopup.getByRole("button", { name: "Close" }).click();
});

test("keeps credentials in the system keyring across restarts, rotation and removal", async () => {
  const openSettings = async () => {
    const opened = electronApp.waitForEvent("window");
    await mainWindow.getByRole("button", { name: "Settings" }).click();
    const settings = await opened;
    await expect(settings.getByLabel("API key")).toBeVisible();
    return settings;
  };
  let settings = await openSettings();
  const save = async () => {
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await expect(settings.locator(".actions [role=status]")).toHaveText("Saved");
    await expect(settings.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
    await expect(settings.getByLabel("API key")).toHaveValue("");
  };
  for (const name of ["anthropic", "gemini", "chatgpt", "deepseek"]) {
    await settings.getByLabel("Provider").selectOption(name);
    await settings.getByLabel("API key").fill("local-" + name + "-key");
  }
  await save();
  await settings.getByLabel("Target language").selectOption("ja");
  await save();
  await electronApp.close();
  await launch();
  settings = await openSettings();
  const expected = { openai: "saved", deepseek: "saved", anthropic: "saved", gemini: "saved", google: "saved" };
  expect(await settings.evaluate(() => window.toratext.config.keyStatus())).toEqual(expected);
  await settings.getByLabel("Provider").selectOption("anthropic");
  await expect(settings.getByLabel("API key")).toHaveAttribute("placeholder", "Saved in system keyring");
  await settings.getByLabel("API key").fill("rotated-anthropic");
  await save();
  await settings.close();

  for (const [provider, credential] of [
    ["chatgpt", "Bearer local-chatgpt-key"], ["deepseek", "Bearer local-deepseek-key"],
    ["anthropic", "rotated-anthropic"], ["gemini", "local-gemini-key"], ["google", "local-cloud-key"],
  ] as const) {
    await configureLocalProvider(provider);
    const popup = await triggerTranslation(`This sentence should use only the selected ${provider} provider.`);
    await expect(popup.getByText("Yerel test çevirisi.")).toBeVisible();
    const request = providerRequests.at(-1);
    expect(request?.credential === credential).toBe(true);
    expect(request?.url === "/" && !request.body.includes(credential)).toBe(true);
    await closeWithEscape(popup);
  }

  settings = await openSettings();
  await settings.getByLabel("Provider").selectOption("gemini");
  await settings.getByRole("button", { name: "Remove", exact: true }).click();
  await save();
  expect(await settings.evaluate(async () => {
    const status = await window.toratext.config.keyStatus();
    return !status.gemini && status.google === "saved";
  })).toBe(true);
  await settings.close();
  const requestsBefore = providerRequests.length;
  const missing = await triggerTranslation("This sentence should never be sent when no key exists.");
  await expect(missing.getByRole("alert")).toContainText("Google Gemini API key is not configured");
  expect(providerRequests).toHaveLength(requestsBefore);
  await closeWithEscape(missing);
  settings = await openSettings();
  await settings.evaluate(() => window.toratext.config.reset());
  expect(await settings.evaluate(() => window.toratext.config.keyStatus())).toEqual({
    openai: "environment", deepseek: "environment",
  });
  await settings.close();
  expect(/apiKey|local-.*-key|rotated-anthropic/.test(
    readFileSync(join(dataDir, "app.config.json"), "utf8")
  )).toBe(false);
});
