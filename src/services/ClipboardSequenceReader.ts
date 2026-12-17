import { logger } from "../utils/logger";

export type ClipboardSequenceReader = () => number | undefined;

interface NativeLibrary {
  func(signature: string): () => number;
}

interface KoffiModule {
  load(path: string): NativeLibrary;
}

/**
 * Windows exposes a monotonically increasing clipboard sequence number. The
 * value changes even when a user copies the same text twice, which is the
 * signal ToraText needs for its double-copy gesture.
 */
export function createClipboardSequenceReader(): ClipboardSequenceReader | undefined {
  if (process.platform !== "win32") {
    return undefined;
  }

  try {
    // Koffi is loaded only on Windows. Linux/macOS use a safe content-hash
    // fallback and the explicit trigger shortcut.
    const koffi = require("koffi") as KoffiModule;
    const user32 = koffi.load("user32.dll");
    const getClipboardSequenceNumber = user32.func(
      "uint32_t GetClipboardSequenceNumber()"
    );

    return () => {
      const value = Number(getClipboardSequenceNumber());
      return Number.isFinite(value) && value > 0 ? value : undefined;
    };
  } catch (error) {
    logger.warn("Windows clipboard sequence tracking is unavailable", { error });
    return undefined;
  }
}
