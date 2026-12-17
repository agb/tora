import { captureSelectedText, SelectionClipboard } from '../services/SelectionCapture';

describe('captureSelectedText', () => {
  it('uses the Linux primary selection instead of stale clipboard text', async () => {
    const clipboard: SelectionClipboard = {
      readText: (type) => type === 'selection'
        ? 'Every selected sentence. Including the final sentence.'
        : 'Only stale clipboard text.',
    };
    const copySelection = jest.fn(async () => true);

    await expect(captureSelectedText({
      clipboard,
      copySelection,
      platform: 'linux',
    })).resolves.toEqual({
      success: true,
      text: 'Every selected sentence. Including the final sentence.',
    });
    expect(copySelection).not.toHaveBeenCalled();
  });

  it('fails safely when Linux has no primary selection', async () => {
    await expect(captureSelectedText({
      clipboard: { readText: () => '   ' },
      copySelection: async () => true,
      platform: 'linux',
    })).resolves.toEqual({ success: false, reason: 'no-selection' });
  });

  it('uses a Linux desktop primary-selection reader when Electron cannot bridge it', async () => {
    const readPrimarySelection = jest.fn(async () =>
      'Complete selection from the desktop clipboard bridge.'
    );
    await expect(captureSelectedText({
      clipboard: { readText: () => '' },
      copySelection: async () => true,
      platform: 'linux',
      readPrimarySelection,
    })).resolves.toEqual({
      success: true,
      text: 'Complete selection from the desktop clipboard bridge.',
    });
    expect(readPrimarySelection).toHaveBeenCalledTimes(1);
  });

  it('captures a fresh Windows copy when the clipboard sequence changes', async () => {
    let copied = false;
    let sequence = 12;
    const result = await captureSelectedText({
      clipboard: { readText: () => copied ? 'Complete selected text.' : 'Stale text.' },
      copySelection: async () => {
        copied = true;
        sequence += 1;
        return true;
      },
      platform: 'win32',
      readClipboardSequence: () => sequence,
      wait: async () => undefined,
    });

    expect(result).toEqual({ success: true, text: 'Complete selected text.' });
  });

  it('never sends unchanged clipboard text when selection capture cannot be proven', async () => {
    await expect(captureSelectedText({
      clipboard: { readText: () => 'Stale text.' },
      copySelection: async () => true,
      platform: 'darwin',
      wait: async () => undefined,
    })).resolves.toEqual({ success: false, reason: 'no-selection' });
  });
});
