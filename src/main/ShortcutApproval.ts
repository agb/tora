import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ShortcutState } from "../core/types/ConfigTypes";

const execute = promisify(execFile);
type Approval = (accelerator: string) => ShortcutState;
const unknownApproval: Approval = () => "unconfirmed";

function normalizedKey(value: string): string {
  const parts = value.toLowerCase().replace(/cmdorctrl|control|primary/g, "ctrl")
    .replace(/back_space/g, "backspace").replace(/page_/g, "page")
    .split(/[+<>]/).filter(Boolean);
  return parts.sort().join("+");
}

// Electron's portal IDs end with the command name. GNOME stores the user's
// actual assignments separately, including empty lists for disabled commands.
export function gnomeApproval(value: string): Approval {
  if (/^(?:@a\(sa\{sv\}\) )?\[\]$/.test(value)) return () => "not-approved";
  const bindings = new Map<string, string[]>();
  for (const match of value.matchAll(/\('([\da-f]{32})-([^']+)',\s*\{([^{}]*)\}\)/gi)) {
    const shortcuts = /'shortcuts':\s*<(?:@as )?\[([^\]]*)\]>/.exec(match[3]);
    if (!shortcuts) continue;
    const id = normalizedKey(match[2]);
    if (bindings.has(id)) return unknownApproval;
    bindings.set(id, Array.from(shortcuts[1].matchAll(/'([^']+)'/g), entry => normalizedKey(entry[1])));
  }
  if (!bindings.size) return unknownApproval;
  return accelerator => {
    const key = normalizedKey(accelerator);
    const triggers = bindings.get(key);
    if (!triggers?.length) return "not-approved";
    return triggers.includes(key) ? "approved" : "remapped";
  };
}

export interface ShortcutPortal {
  gnome: boolean;
  check(): Promise<Approval>;
}

export function shortcutPortal(desktopId: string, ozone: string): ShortcutPortal | undefined {
  if (process.platform !== "linux" || ozone === "x11" || (ozone !== "wayland" &&
      process.env.XDG_SESSION_TYPE !== "wayland" && !process.env.WAYLAND_DISPLAY)) return;
  const gnome = process.env.XDG_CURRENT_DESKTOP?.toLowerCase().split(":").includes("gnome") ?? false;
  return {
    gnome,
    async check() {
      if (!gnome) return unknownApproval;
      try {
        const schema = "org.gnome.settings-daemon.global-shortcuts";
        const get = async (name: string, key: string) => (await execute(
          "gsettings", ["get", name, key], { timeout: 1500, maxBuffer: 65536 },
        )).stdout.trim();
        const apps = await get(schema, "applications");
        if (!apps.includes(`'${desktopId}'`)) return () => "not-approved";
        const path = `/org/gnome/settings-daemon/global-shortcuts/${desktopId}/`;
        return gnomeApproval(await get(`${schema}.application:${path}`, "shortcuts"));
      } catch {
        return unknownApproval;
      }
    },
  };
}
