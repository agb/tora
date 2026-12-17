import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface EditableTarget {
  identity: string;
  digest: string;
}

export function selectionDigest(text: string): string {
  return createHash("sha256").update(text.trim().replace(/\r\n/g, "\n")).digest("base64");
}

// A second probe sends paste only after matching the same control and selection.
// Neither the selection nor the translation goes through argv or stdout.
export async function probeEditor(
  appPath: string,
  digest: string,
  expectedIdentity = "",
): Promise<EditableTarget | null> {
  const windows = process.platform === "win32";
  if (!windows && (process.platform !== "linux" || process.env.XDG_SESSION_TYPE === "wayland")) {
    return null;
  }
  const script = readFileSync(join(appPath, "assets", "native", windows ? "editable.ps1" : "editable.py"), "utf8");
  const file = windows ? "powershell.exe" : "/usr/bin/python3";
  const args = windows ? ["-NoProfile", "-NonInteractive", "-Command", script] : ["-I", "-c", script];
  return new Promise(resolve => {
    const child = execFile(file, args, { timeout: 3000, windowsHide: true, maxBuffer: 4096 },
      (error, output) => {
        const identity = output.trim();
        if (error || !/^[\w.:/-]{1,512}$/.test(identity) || (expectedIdentity && expectedIdentity !== identity)) {
          resolve(null);
        } else {
          resolve({ identity, digest });
        }
      });
    child.stdin?.on("error", () => resolve(null));
    child.stdin?.end(`${digest}\n${expectedIdentity}\n`);
  });
}
