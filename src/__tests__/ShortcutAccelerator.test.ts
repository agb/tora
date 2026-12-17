import {
  captureShortcut,
  formatShortcut,
  isValidShortcutAccelerator,
} from '../core/ShortcutAccelerator';

describe('ShortcutAccelerator', () => {
  it('records a cross-platform accelerator from the pressed chord', () => {
    expect(captureShortcut({
      altKey: true,
      ctrlKey: true,
      key: 'c',
      metaKey: false,
      shiftKey: false,
    })).toEqual({ status: 'captured', accelerator: 'CmdOrCtrl+Alt+C' });

    expect(captureShortcut({
      altKey: true,
      ctrlKey: false,
      key: 'm',
      metaKey: true,
      shiftKey: true,
    })).toEqual({ status: 'captured', accelerator: 'CmdOrCtrl+Alt+Shift+M' });
  });

  it('keeps listening for modifiers, rejects bare keys, and cancels with Escape', () => {
    expect(captureShortcut({
      altKey: false,
      ctrlKey: true,
      key: 'Control',
      metaKey: false,
      shiftKey: false,
    })).toEqual({ status: 'pending' });
    expect(captureShortcut({
      altKey: false,
      ctrlKey: false,
      key: 'x',
      metaKey: false,
      shiftKey: false,
    })).toMatchObject({ status: 'invalid' });
    expect(captureShortcut({
      altKey: false,
      ctrlKey: false,
      key: 'Escape',
      metaKey: false,
      shiftKey: false,
    })).toEqual({ status: 'cancelled' });
  });

  it('validates recorder output and formats it for users', () => {
    expect(isValidShortcutAccelerator('CmdOrCtrl+Alt+C')).toBe(true);
    expect(isValidShortcutAccelerator('Alt+F12')).toBe(true);
    expect(isValidShortcutAccelerator('C')).toBe(false);
    expect(isValidShortcutAccelerator('CmdOrCtrl+Alt+?')).toBe(false);
    expect(formatShortcut('CmdOrCtrl+Alt+C')).toBe('Ctrl + Alt + C');
    expect(formatShortcut('CmdOrCtrl+Alt+C', 'darwin')).toBe('Command + Alt + C');
  });
});
