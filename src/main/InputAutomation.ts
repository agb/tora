import { execFile } from "child_process";
import { logger } from "../utils/logger";

function run(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

export async function copySelectionFromForegroundApplication(): Promise<boolean> {
  try {
    if (process.platform === "linux") {
      await run("xdotool", ["key", "--clearmodifiers", "ctrl+c"]);
      return true;
    }
    if (process.platform === "win32") {
      await run("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$shell = New-Object -ComObject WScript.Shell; $shell.SendKeys('^c')",
      ]);
      return true;
    }
    if (process.platform === "darwin") {
      await run("osascript", [
        "-e",
        'tell application "System Events" to keystroke "c" using command down',
      ]);
      return true;
    }
  } catch (error) {
    logger.error("Selection copy automation failed", { error });
  }
  return false;
}
