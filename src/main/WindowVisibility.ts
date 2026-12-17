export interface WindowVisibilityTarget {
  focus(): void;
  hide(): void;
  isMinimized(): boolean;
  isVisible(): boolean;
  restore(): void;
  show(): void;
}

export type WindowToggleResult = "hidden" | "shown";

export function revealWindow(window: WindowVisibilityTarget): void {
  if (window.isMinimized()) {
    window.restore();
  }
  window.show();
  window.focus();
}

export function toggleWindowVisibility(
  window: WindowVisibilityTarget
): WindowToggleResult {
  if (window.isVisible() && !window.isMinimized()) {
    window.hide();
    return "hidden";
  }

  revealWindow(window);
  return "shown";
}
