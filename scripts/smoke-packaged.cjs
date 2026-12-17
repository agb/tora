const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { _electron: electron } = require("@playwright/test");

async function main() {
  const executablePath = path.resolve(process.argv[2] || "");
  if (!process.argv[2] || !existsSync(executablePath)) {
    throw new Error("Pass the path to a packaged ToraText executable");
  }

  const dataDir = mkdtempSync(path.join(tmpdir(), "tora-packaged-smoke-"));
  const environment = { ...process.env, TORA_DATA_DIR: dataDir };
  delete environment.ELECTRON_RUN_AS_NODE;

  let application;
  try {
    application = await electron.launch({
      executablePath,
      args: process.platform === "linux"
        ? ["--no-sandbox", "--disable-gpu", "--ozone-platform=x11"]
        : [],
      env: environment,
      timeout: 30_000,
    });
    const window = await application.firstWindow({ timeout: 20_000 });
    const title = await window.title();
    const nodeAccess = await window.evaluate(() => typeof window.require);
    if (title !== "ToraText" || nodeAccess !== "undefined") {
      throw new Error(`Unexpected packaged renderer: title=${title}, require=${nodeAccess}`);
    }
    const opened = application.waitForEvent("window");
    await window.getByRole("button", { name: "Settings" }).click();
    const settings = await opened;
    await settings.getByLabel("Provider").selectOption("gemini");
    await settings.getByLabel("API key").fill("packaged-test-credential");
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await settings.getByRole("button", { name: "Remove", exact: true }).waitFor({ timeout: 10000 });
    const saved = await settings.evaluate(async () => {
      const config = await window.toratext.config.get();
      const status = await window.toratext.config.keyStatus();
      return status.gemini === "saved" && !JSON.stringify(config).includes("packaged-test-credential");
    });
    const file = readFileSync(path.join(dataDir, "app.config.json"), "utf8");
    if (!saved || /apiKey|packaged-test-credential/.test(file)) {
      throw new Error("Packaged keyring isolation failed");
    }
    await settings.getByRole("button", { name: "Remove", exact: true }).click();
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await settings.getByPlaceholder("Required for translation").waitFor({ timeout: 10000 });
    if (await settings.evaluate(async () => !!(await window.toratext.config.keyStatus()).gemini)) {
      throw new Error("Packaged keyring removal failed");
    }
  } finally {
    await application?.close();
    const { systemVault } = require("../dist/main/services/ProviderVault");
    systemVault(dataDir).update({ gemini: null });
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
