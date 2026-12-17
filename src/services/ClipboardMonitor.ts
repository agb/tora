/**
 * Clipboard Monitor Service
 * Monitors clipboard for changes and triggers text processing
 */

import {
  ClipboardContent,
  ClipboardChangeEvent,
  ClipboardMonitorConfig,
  ClipboardMonitorState,
  ClipboardError,
  DEFAULT_CLIPBOARD_CONFIG,
} from "../core/types/ClipboardTypes";
import {
  isValidTextForProcessing,
  sanitizeClipboardText,
  createTextContent,
  calculateTextHash,
  debounce,
} from "../utils/ClipboardUtils";
import { logger } from "../utils/logger";
import { ClipboardSequenceReader } from "./ClipboardSequenceReader";

/**
 * Clipboard change listener type
 */
export type ClipboardChangeListener = (event: ClipboardChangeEvent) => void;

/**
 * Clipboard Monitor class
 */
export class ClipboardMonitor {
  private config: ClipboardMonitorConfig;
  private state: ClipboardMonitorState = "idle";
  private pollingInterval: ReturnType<typeof setTimeout> | null = null;
  private lastContent: ClipboardContent | undefined;
  private lastProcessedHash: string = "";
  private listeners: ClipboardChangeListener[] = [];
  private debouncedNotify: (event: ClipboardChangeEvent) => void;
  private readClipboardSequence?: ClipboardSequenceReader;
  private lastSequenceNumber: number | undefined;
  private sequenceReadFailed = false;

  // Adaptive polling: Değişiklik yoksa interval'ı artır, kaynak tüketimini azalt
  private consecutiveNoChangeCount: number = 0;
  private currentPollingInterval: number;
  private readonly MIN_INTERVAL = 50;
  private readonly MAX_INTERVAL = 2000; // Maximum interval (kaynak tasarrufu için)
  private readonly ADAPTIVE_THRESHOLD_1 = 10; // 10 kontrol sonra 500ms'ye çık
  private readonly ADAPTIVE_THRESHOLD_2 = 30; // 30 kontrol sonra 1000ms'ye çık
  private readonly ADAPTIVE_THRESHOLD_3 = 60; // 60 kontrol sonra 2000ms'ye çık

  // Clipboard read/write functions (to be provided by platform-specific implementation)
  private readClipboard: () => Promise<string>;
  private writeClipboard: (text: string) => Promise<void>;

  constructor(
    config: Partial<ClipboardMonitorConfig> = {},
    readClipboard?: () => Promise<string>,
    writeClipboard?: (text: string) => Promise<void>,
    readClipboardSequence?: ClipboardSequenceReader
  ) {
    this.config = { ...DEFAULT_CLIPBOARD_CONFIG, ...config };

    // Use provided functions or defaults
    this.readClipboard = readClipboard || this.defaultReadClipboard.bind(this);
    this.writeClipboard =
      writeClipboard || this.defaultWriteClipboard.bind(this);
    this.readClipboardSequence = readClipboardSequence;

    // Initialize adaptive polling with minimum interval
    this.currentPollingInterval = this.readClipboardSequence
      ? this.MIN_INTERVAL
      : this.config.pollingInterval || this.MIN_INTERVAL;

    // Create debounced notify function
    this.debouncedNotify = debounce(
      this.notifyListeners.bind(this),
      this.config.debounceDelay || 300
    );
  }

  /**
   * Default clipboard read (placeholder - to be replaced by platform-specific implementation)
   */
  private async defaultReadClipboard(): Promise<string> {
    // This would be replaced by actual clipboard access in Electron
    // For now, throw an error to indicate it needs implementation
    throw new ClipboardError(
      "Clipboard read not implemented",
      "NOT_IMPLEMENTED"
    );
  }

  /**
   * Default clipboard write (placeholder - to be replaced by platform-specific implementation)
   */
  private async defaultWriteClipboard(_text: string): Promise<void> {
    // This would be replaced by actual clipboard access in Electron
    throw new ClipboardError(
      "Clipboard write not implemented",
      "NOT_IMPLEMENTED"
    );
  }

  /**
   * Get current state
   */
  public getState(): ClipboardMonitorState {
    return this.state;
  }

  /**
   * Check if monitor is running
   */
  public isRunning(): boolean {
    return this.state === "monitoring";
  }

  /**
   * Add event listener (alias for onChange for compatibility)
   */
  public on(event: "change", listener: ClipboardChangeListener): void {
    if (event === "change") {
      this.onChange(listener);
    }
  }

  /**
   * Remove event listener
   */
  public off(event: "change", listener: ClipboardChangeListener): void {
    if (event === "change") {
      this.removeListener(listener);
    }
  }

  /**
   * Read clipboard content (public)
   */
  public async getClipboardText(): Promise<string> {
    return this.readClipboard();
  }

  /**
   * Write to clipboard content (public)
   */
  public async setClipboardText(text: string): Promise<void> {
    return this.writeClipboard(text);
  }

  /**
   * Start monitoring clipboard
   */
  public start(): void {
    if (this.state === "monitoring") {
      logger.warn("Clipboard monitor already running");
      return;
    }

    this.state = "monitoring";
    void this.initializeLastContent().finally(() => {
      if (
        this.state === "monitoring" &&
        this.config.pollingInterval &&
        this.config.pollingInterval > 0
      ) {
        this.startPolling();
      }
    });

    logger.info("Clipboard monitor started");
  }

  /**
   * Initialize lastContent with current clipboard to prevent false triggers on startup
   * Synchronous version for immediate initialization
   */
  private async initializeLastContent(): Promise<void> {
    try {
      const text = await this.readClipboard();
      const sanitizedText = sanitizeClipboardText(text);

      if (
        isValidTextForProcessing(
          sanitizedText,
          this.config.minTextLength,
          this.config.maxTextLength
        )
      ) {
        this.lastContent = createTextContent(sanitizedText);
        this.lastProcessedHash = calculateTextHash(sanitizedText);
      } else {
        this.lastContent = undefined;
        this.lastProcessedHash = "";
      }

      this.lastSequenceNumber = this.getClipboardSequenceNumber();
    } catch (error) {
      this.lastContent = undefined;
      this.lastProcessedHash = "";
      logger.warn("Could not read initial clipboard state", { error });
    }
  }

  /**
   * Stop monitoring clipboard
   */
  public stop(): void {
    if (this.state === "idle") {
      return;
    }

    this.stopPolling(); // Safe to call even if polling is disabled
    this.state = "idle";
    logger.info("Clipboard monitor stopped");
  }

  /**
   * Pause monitoring
   */
  public pause(): void {
    if (this.state !== "monitoring") {
      return;
    }

    this.stopPolling();
    this.state = "paused";
    logger.info("Clipboard monitor paused");
  }

  /**
   * Resume monitoring
   */
  public resume(): void {
    if (this.state !== "paused") {
      return;
    }

    this.state = "monitoring";
    if (this.config.pollingInterval && this.config.pollingInterval > 0) {
      this.startPolling();
    }
    logger.info("Clipboard monitor resumed");
  }

  /**
   * Start polling clipboard with adaptive interval
   */
  private startPolling(): void {
    if (this.pollingInterval) {
      return;
    }

    // Reset adaptive polling state
    this.consecutiveNoChangeCount = 0;
    this.currentPollingInterval = this.readClipboardSequence
      ? this.MIN_INTERVAL
      : this.config.pollingInterval || this.MIN_INTERVAL;

    this.scheduleNextCheck();
  }

  /**
   * Schedule next clipboard check with adaptive interval
   */
  private scheduleNextCheck(): void {
    if (this.state !== "monitoring") {
      return;
    }

    // Clear existing interval if any
    if (this.pollingInterval) {
      clearTimeout(this.pollingInterval);
    }

    // Schedule next check with current adaptive interval
    this.pollingInterval = setTimeout(async () => {
      this.pollingInterval = null;
      await this.checkClipboard();
      this.scheduleNextCheck();
    }, this.currentPollingInterval);
  }

  /**
   * Update adaptive polling interval based on activity
   */
  private updateAdaptiveInterval(hasChange: boolean): void {
    if (this.readClipboardSequence) {
      this.currentPollingInterval = this.MIN_INTERVAL;
      return;
    }

    if (hasChange) {
      // Değişiklik oldu: Hızlı polling'e dön (double CTRL+C detection için)
      this.consecutiveNoChangeCount = 0;
      this.currentPollingInterval = this.MIN_INTERVAL;
    } else {
      // Değişiklik yok: Interval'ı kademeli olarak artır
      this.consecutiveNoChangeCount++;

      if (this.consecutiveNoChangeCount >= this.ADAPTIVE_THRESHOLD_3) {
        // 60+ kontrol sonra: Çok yavaş (2000ms) - maksimum kaynak tasarrufu
        this.currentPollingInterval = this.MAX_INTERVAL;
      } else if (this.consecutiveNoChangeCount >= this.ADAPTIVE_THRESHOLD_2) {
        // 30+ kontrol sonra: Yavaş (1000ms)
        this.currentPollingInterval = 1000;
      } else if (this.consecutiveNoChangeCount >= this.ADAPTIVE_THRESHOLD_1) {
        // 10+ kontrol sonra: Orta (500ms)
        this.currentPollingInterval = 500;
      }
      // 10'dan az: Hızlı kal (100ms) - double CTRL+C detection için
    }
  }

  /**
   * Stop polling clipboard
   */
  private stopPolling(): void {
    if (this.pollingInterval) {
      clearTimeout(this.pollingInterval);
      this.pollingInterval = null;
    }
    // Reset adaptive polling state
    this.consecutiveNoChangeCount = 0;
    this.currentPollingInterval = this.readClipboardSequence
      ? this.MIN_INTERVAL
      : this.config.pollingInterval || this.MIN_INTERVAL;
  }

  private getClipboardSequenceNumber(): number | undefined {
    if (!this.readClipboardSequence || this.sequenceReadFailed) {
      return undefined;
    }

    try {
      return this.readClipboardSequence();
    } catch (error) {
      this.sequenceReadFailed = true;
      logger.warn("Clipboard sequence reader failed; using content fallback", {
        error,
      });
      return undefined;
    }
  }

  /**
   * Check clipboard for changes
   */
  private async checkClipboard(): Promise<void> {
    if (this.state !== "monitoring") {
      return;
    }

    try {
      const sequenceNumber = this.getClipboardSequenceNumber();
      const hasSequenceSignal = sequenceNumber !== undefined;

      if (
        hasSequenceSignal &&
        this.lastSequenceNumber !== undefined &&
        sequenceNumber === this.lastSequenceNumber
      ) {
        this.updateAdaptiveInterval(false);
        return;
      }

      const text = await this.readClipboard();
      const sanitizedText = sanitizeClipboardText(text);

      if (hasSequenceSignal) {
        this.lastSequenceNumber = sequenceNumber;
      }

      // Check if text is valid for processing
      if (
        !isValidTextForProcessing(
          sanitizedText,
          this.config.minTextLength,
          this.config.maxTextLength
        )
      ) {
        // Don't log every invalid text check to avoid spam
        // No change detected - update adaptive interval
        this.updateAdaptiveInterval(false);
        return;
      }

      // Without a platform sequence signal, unchanged text must never become a
      // synthetic event. Windows uses its sequence counter to distinguish two
      // real copies that happen to contain identical text.
      const currentHash = calculateTextHash(sanitizedText);

      // Create new content
      const newContent = createTextContent(sanitizedText);

      const hasRealChange = hasSequenceSignal
        ? sequenceNumber !== undefined
        : currentHash !== this.lastProcessedHash;

      if (hasRealChange) {
        // Update state
        const previousContent = this.lastContent;
        this.lastContent = newContent;
        this.lastProcessedHash = currentHash;

        // Notify listeners immediately (no debounce for double CTRL+C detection)
        // Always notify listeners, not just when autoProcess is enabled
        // This allows double CTRL+C detection to work even when autoProcess is disabled
        if (this.config.debounceDelay && this.config.debounceDelay > 0) {
          // Use debounced notify if debounce is enabled
          this.debouncedNotify({
            previousContent,
            newContent,
            changed: true,
          });
        } else {
          // Notify immediately if no debounce
          this.notifyListeners({
            previousContent,
            newContent,
            changed: true,
          });
        }

        // Real change detected - reset to fast polling
        this.updateAdaptiveInterval(true);
      } else {
        // No change - update adaptive interval
        this.updateAdaptiveInterval(false);
      }
    } catch (error) {
      // Don't log "not implemented" errors during polling
      if (error instanceof ClipboardError && error.code === "NOT_IMPLEMENTED") {
        logger.error("Clipboard read is not implemented");
        return;
      }

      logger.error("Error checking clipboard", { error });
    }
  }

  /**
   * Notify all listeners of clipboard change
   */
  private notifyListeners(event: ClipboardChangeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        logger.error("Error in clipboard listener", { error });
      }
    }
  }

  /**
   * Add clipboard change listener
   */
  public onChange(listener: ClipboardChangeListener): void {
    this.listeners.push(listener);
  }

  /**
   * Remove clipboard change listener
   */
  public removeListener(listener: ClipboardChangeListener): void {
    const index = this.listeners.indexOf(listener);
    if (index > -1) {
      this.listeners.splice(index, 1);
    }
  }

  /**
   * Read current clipboard content
   */
  public async read(): Promise<ClipboardContent> {
    try {
      const text = await this.readClipboard();
      return createTextContent(sanitizeClipboardText(text));
    } catch (error) {
      throw new ClipboardError(
        `Failed to read clipboard: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "READ_ERROR",
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Write text to clipboard
   */
  public async write(text: string): Promise<void> {
    try {
      // Update internal state to prevent re-processing our own write
      const sanitized = sanitizeClipboardText(text);
      this.lastContent = createTextContent(sanitized);
      this.lastProcessedHash = calculateTextHash(sanitized);

      await this.writeClipboard(text);
      this.lastSequenceNumber = this.getClipboardSequenceNumber();
      logger.debug("Text written to clipboard", { length: text.length });
    } catch (error) {
      throw new ClipboardError(
        `Failed to write to clipboard: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "WRITE_ERROR",
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Update configuration
   */
  public updateConfig(config: Partial<ClipboardMonitorConfig>): void {
    const wasRunning = this.state === "monitoring";

    if (wasRunning) {
      this.stop();
    }

    this.config = { ...this.config, ...config };

    // Recreate debounced function with new delay
    if (config.debounceDelay !== undefined) {
      this.debouncedNotify = debounce(
        this.notifyListeners.bind(this),
        config.debounceDelay
      );
    }

    if (wasRunning) {
      this.start();
    }
  }

  /**
   * Get current configuration
   */
  public getConfig(): ClipboardMonitorConfig {
    return { ...this.config };
  }

  /**
   * Reset last processed content (allows re-processing same content)
   */
  public resetLastProcessed(): void {
    this.lastContent = undefined;
    this.lastProcessedHash = "";
  }
}
