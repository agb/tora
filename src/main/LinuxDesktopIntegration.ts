import {
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import * as path from "node:path";

export const PRODUCTION_LINUX_DESKTOP_ID = "com.toratext.app";
export const DEVELOPMENT_LINUX_DESKTOP_ID = "com.toratext.app.development";

export interface DevelopmentDesktopEntryOptions {
  appPath: string;
  executablePath: string;
  iconPath: string;
  desktopId?: string;
  dataHome?: string;
}

export interface DesktopEntryInstallResult {
  changed: boolean;
  filePath: string;
}

export interface LinuxShortcutPortalApp {
  commandLine: {
    appendSwitch(name: string, value: string): void;
  };
  setDesktopName(name: string): void;
}

function validateDesktopId(desktopId: string): void {
  if (!/^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)+$/.test(desktopId)) {
    throw new Error("Invalid Linux desktop identity");
  }
}

export function configureLinuxShortcutPortal(
  app: LinuxShortcutPortalApp,
  desktopId: string
): void {
  validateDesktopId(desktopId);
  app.commandLine.appendSwitch("enable-features", "GlobalShortcutsPortal");
  app.setDesktopName(`${desktopId}.desktop`);
}

function escapeDesktopString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

function quoteExecArgument(value: string): string {
  return `"${value.replace(/(["\\`$])/g, "\\$1")}"`;
}

function resolveDataHome(dataHome?: string): string {
  if (dataHome && path.isAbsolute(dataHome)) {
    return dataHome;
  }
  return path.join(homedir(), ".local", "share");
}

export function buildDevelopmentDesktopEntry(
  options: DevelopmentDesktopEntryOptions
): string {
  const desktopId = options.desktopId || DEVELOPMENT_LINUX_DESKTOP_ID;
  validateDesktopId(desktopId);
  return [
    "[Desktop Entry]",
    "Type=Application",
    "Name=ToraText Development",
    `Exec=${quoteExecArgument(options.executablePath)} ${quoteExecArgument(options.appPath)}`,
    `Icon=${escapeDesktopString(options.iconPath)}`,
    "Terminal=false",
    "NoDisplay=true",
    `StartupWMClass=${escapeDesktopString(desktopId)}`,
    "Categories=Utility;",
    "",
  ].join("\n");
}

export function ensureDevelopmentDesktopEntry(
  options: DevelopmentDesktopEntryOptions
): DesktopEntryInstallResult {
  const desktopId = options.desktopId || DEVELOPMENT_LINUX_DESKTOP_ID;
  validateDesktopId(desktopId);
  const applicationsDir = path.join(
    resolveDataHome(options.dataHome),
    "applications"
  );
  const filePath = path.join(applicationsDir, `${desktopId}.desktop`);
  const contents = buildDevelopmentDesktopEntry({ ...options, desktopId });

  mkdirSync(applicationsDir, { recursive: true, mode: 0o700 });
  const existingEntry = lstatSync(filePath, { throwIfNoEntry: false });
  if (existingEntry) {
    if (existingEntry.isSymbolicLink()) {
      throw new Error("Refusing to replace a symbolic-link desktop entry");
    }
    if (readFileSync(filePath, "utf8") === contents) {
      return { changed: false, filePath };
    }
  }

  writeFileSync(filePath, contents, { encoding: "utf8", mode: 0o600 });
  return { changed: true, filePath };
}
