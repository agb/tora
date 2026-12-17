import {
  toggleWindowVisibility,
  WindowVisibilityTarget,
} from "../main/WindowVisibility";

function createWindow(
  visible: boolean,
  minimized: boolean
): WindowVisibilityTarget & Record<"focus" | "hide" | "restore" | "show", jest.Mock> {
  return {
    focus: jest.fn(),
    hide: jest.fn(),
    isMinimized: () => minimized,
    isVisible: () => visible,
    restore: jest.fn(),
    show: jest.fn(),
  };
}

describe("toggleWindowVisibility", () => {
  it("hides a visible non-minimized window", () => {
    const window = createWindow(true, false);
    expect(toggleWindowVisibility(window)).toBe("hidden");
    expect(window.hide).toHaveBeenCalledTimes(1);
    expect(window.show).not.toHaveBeenCalled();
  });

  it("shows and focuses a hidden window", () => {
    const window = createWindow(false, false);
    expect(toggleWindowVisibility(window)).toBe("shown");
    expect(window.show).toHaveBeenCalledTimes(1);
    expect(window.focus).toHaveBeenCalledTimes(1);
  });

  it("restores, shows, and focuses a minimized window", () => {
    const window = createWindow(true, true);
    expect(toggleWindowVisibility(window)).toBe("shown");
    expect(window.restore).toHaveBeenCalledTimes(1);
    expect(window.show).toHaveBeenCalledTimes(1);
    expect(window.focus).toHaveBeenCalledTimes(1);
  });
});
