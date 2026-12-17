import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildDevelopmentDesktopEntry,
  configureLinuxShortcutPortal,
  DEVELOPMENT_LINUX_DESKTOP_ID,
  ensureDevelopmentDesktopEntry,
  PRODUCTION_LINUX_DESKTOP_ID,
} from "../main/LinuxDesktopIntegration";

describe("LinuxDesktopIntegration", () => {
  it("enables the Wayland shortcut portal under the stable desktop identity", () => {
    const appendSwitch = jest.fn();
    const setDesktopName = jest.fn();

    configureLinuxShortcutPortal({
      commandLine: { appendSwitch },
      setDesktopName,
    }, DEVELOPMENT_LINUX_DESKTOP_ID);

    expect(appendSwitch).toHaveBeenCalledWith(
      "enable-features",
      "GlobalShortcutsPortal"
    );
    expect(setDesktopName).toHaveBeenCalledWith(
      `${DEVELOPMENT_LINUX_DESKTOP_ID}.desktop`
    );
  });

  it("builds a hidden desktop entry with a stable portal identity", () => {
    const entry = buildDevelopmentDesktopEntry({
      appPath: "/tmp/Tora Text",
      executablePath: "/tmp/electron",
      iconPath: "/tmp/Tora Text/icon.svg",
    });

    expect(entry).toContain(`StartupWMClass=${DEVELOPMENT_LINUX_DESKTOP_ID}`);
    expect(entry).toContain('Exec="/tmp/electron" "/tmp/Tora Text"');
    expect(entry).toContain("NoDisplay=true");
  });

  it("writes the development entry only when its contents change", () => {
    const dataHome = mkdtempSync(join(tmpdir(), "tora-desktop-entry-"));
    try {
      const options = {
        appPath: "/workspace/tora-text",
        executablePath: "/workspace/node_modules/electron/electron",
        iconPath: "/workspace/tora-text/assets/icon.svg",
        dataHome,
      };
      const first = ensureDevelopmentDesktopEntry(options);
      const second = ensureDevelopmentDesktopEntry(options);

      expect(first.changed).toBe(true);
      expect(second).toEqual({ changed: false, filePath: first.filePath });
      expect(readFileSync(first.filePath, "utf8")).toContain(
        `StartupWMClass=${DEVELOPMENT_LINUX_DESKTOP_ID}`
      );
    } finally {
      rmSync(dataHome, { recursive: true, force: true });
    }
  });

  it("rejects invalid identities and symbolic-link destinations", () => {
    const dataHome = mkdtempSync(join(tmpdir(), "tora-desktop-entry-"));
    const applicationsDir = join(dataHome, "applications");
    const target = join(dataHome, "unrelated.desktop");
    try {
      expect(() =>
        buildDevelopmentDesktopEntry({
          appPath: "/workspace/tora-text",
          executablePath: "/workspace/electron",
          iconPath: "/workspace/icon.svg",
          desktopId: "../outside",
        })
      ).toThrow("Invalid Linux desktop identity");

      ensureDevelopmentDesktopEntry({
        appPath: "/workspace/tora-text",
        executablePath: "/workspace/electron",
        iconPath: "/workspace/icon.svg",
        dataHome,
      });
      rmSync(join(applicationsDir, `${DEVELOPMENT_LINUX_DESKTOP_ID}.desktop`));
      symlinkSync(target, join(applicationsDir, `${DEVELOPMENT_LINUX_DESKTOP_ID}.desktop`));

      expect(() =>
        ensureDevelopmentDesktopEntry({
          appPath: "/workspace/tora-text",
          executablePath: "/workspace/electron",
          iconPath: "/workspace/icon.svg",
          dataHome,
        })
      ).toThrow("Refusing to replace a symbolic-link desktop entry");
    } finally {
      rmSync(dataHome, { recursive: true, force: true });
    }
  });

  it("keeps packaged Linux metadata aligned with the production identity", () => {
    const packageMetadata: unknown = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8")
    );

    expect(packageMetadata).toMatchObject({
      desktopName: `${PRODUCTION_LINUX_DESKTOP_ID}.desktop`,
      build: {
        linux: {
          syncDesktopName: true,
        },
      },
    });
  });
});
