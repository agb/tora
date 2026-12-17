// Keep disposable Linux credentials off the user's login bus and keyring.
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const environment = { ...process.env };
for (const name of ["OPENAI", "DEEPSEEK", "ANTHROPIC", "GEMINI", "GOOGLE_TRANSLATE", "GOOGLE"]) {
  delete environment[`${name}_API_KEY`];
}

const args = [process.execPath, ...process.argv.slice(2)];
let directory;
try {
  if (process.platform === "linux") {
    // Resolve Electron before changing HOME so the download cache remains usable.
    require("electron");
    directory = mkdtempSync(join(tmpdir(), "tora-keyring-"));
    Object.assign(environment, {
      HOME: directory,
      XDG_RUNTIME_DIR: directory,
      XDG_DATA_HOME: join(directory, "data"),
      XDG_CONFIG_HOME: join(directory, "config"),
      XDG_CACHE_HOME: join(directory, "cache"),
    });
    delete environment.GNOME_KEYRING_CONTROL;
    args.unshift("dbus-run-session", "--config-file=" + join(__dirname, "test-session.conf"), "--", "sh", "-ec", `
      printf 'ephemeral' | gnome-keyring-daemon --unlock --components=secrets >/dev/null
      exec "$@"
    `, "tora-test");
  }
  const [command, ...parameters] = args;
  const result = spawnSync(command, parameters, { env: environment, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if (directory) rmSync(directory, { recursive: true, force: true });
}
