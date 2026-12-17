import { execFile } from "child_process";
import { EditableTarget, probeEditor, selectionDigest } from "./EditableTarget";
import { logger } from "../utils/logger";

interface NativeLibrary {
  func(signature: string): (...args: unknown[]) => unknown;
}

interface KoffiModule {
  load(path: string): NativeLibrary;
}

type FocusTarget =
  | { platform: "win32"; handle: unknown }
  | { platform: "linux"; windowId: string }
  | { platform: "darwin"; application: string };

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout: 1500 }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(stdout.trim());
    });
  });
}

export class FocusTargetManager {
  private target: FocusTarget | null = null;
  private getForegroundWindow?: () => unknown;
  private setForegroundWindow?: (handle: unknown) => unknown;

  private editor: EditableTarget | null = null;

  public constructor(private readonly appPath: string) {
    if (process.platform !== "win32") {
      return;
    }

    try {
      const koffi = require("koffi") as KoffiModule;
      const user32 = koffi.load("user32.dll");
      this.getForegroundWindow = user32.func("void *GetForegroundWindow()") as () => unknown;
      this.setForegroundWindow = user32.func(
        "int SetForegroundWindow(void *hWnd)"
      ) as (handle: unknown) => unknown;
    } catch (error) {
      logger.warn("Windows focus tracking is unavailable", { error });
    }
  }

  public async capture(text: string): Promise<boolean> {
    this.release();
    await this.captureWindow();
    if (!this.target) return false;
    try {
      this.editor = await probeEditor(this.appPath, selectionDigest(text));
      return this.editor !== null;
    } catch {
      return false;
    }
  }

  public async paste(): Promise<boolean> {
    const editor = this.editor;
    if (!editor) return false;
    try {
      return !!await probeEditor(this.appPath, editor.digest, editor.identity);
    } catch {
      return false;
    }
  }

  private async captureWindow(): Promise<void> {
    try {
      if (process.platform === "win32" && this.getForegroundWindow) {
        const handle = this.getForegroundWindow();
        if (handle) {
          this.target = { platform: "win32", handle };
        }
        return;
      }

      if (process.platform === "linux" && process.env.XDG_SESSION_TYPE !== "wayland") {
        const windowId = await run("xdotool", ["getactivewindow"]);
        if (windowId) {
          this.target = { platform: "linux", windowId };
        }
        return;
      }

      if (process.platform === "darwin") {
        const application = await run("osascript", [
          "-e",
          'tell application "System Events" to get name of first process whose frontmost is true',
        ]);
        if (application) {
          this.target = { platform: "darwin", application };
        }
      }
    } catch (error) {
      this.target = null;
      logger.debug("Could not capture foreground application", { error });
    }
  }

  public async restore(): Promise<boolean> {
    const target = this.target;
    if (!target) {
      return false;
    }

    try {
      if (target.platform === "win32" && this.setForegroundWindow) {
        return Number(this.setForegroundWindow(target.handle)) !== 0;
      }
      if (target.platform === "linux") {
        await run("xdotool", ["windowactivate", "--sync", target.windowId]);
        return true;
      }
      if (target.platform === "darwin") {
        await run("osascript", [
          "-e",
          `tell application ${JSON.stringify(target.application)} to activate`,
        ]);
        return true;
      }
    } catch (error) {
      logger.warn("Could not restore the source application focus", { error });
    }
    return false;
  }

  public release(): void {
    this.editor = null;
    this.target = null;
  }
}
