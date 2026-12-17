const { copyFileSync, cpSync, existsSync, mkdirSync } = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

module.exports.default = async function prepareNative(context) {
  if (context.electronPlatformName !== "win32") return;

  const root = context.packager.projectDir;
  const stage = path.join(root, ".native", "win32");
  const packages = [
    "@koromix/koffi-win32-x64",
    "@napi-rs/keyring-win32-x64-msvc",
  ];
  mkdirSync(stage, { recursive: true });
  if (process.platform === "win32") {
    for (const name of packages) {
      cpSync(path.join(root, "node_modules", name), path.join(stage, "node_modules", name), {
        recursive: true,
      });
    }
  } else {
    // Cross builds need Windows binaries, with the same integrity checks as a native npm ci.
    for (const file of ["package.json", "package-lock.json"]) {
      copyFileSync(path.join(root, file), path.join(stage, file));
    }
    execFileSync("npm", [
      "ci", "--os=win32", "--cpu=x64", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund",
    ], { cwd: stage, stdio: "inherit" });
  }

  for (const name of packages) {
    if (!existsSync(path.join(stage, "node_modules", name, "package.json"))) {
      throw new Error(`Missing Windows native dependency: ${name}`);
    }
  }
};
