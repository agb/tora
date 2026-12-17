/**
 * Clipboard-related type definitions
 */

/**
 * Clipboard content type
 */
export type ClipboardContentType = 'text' | 'html' | 'rtf' | 'image' | 'files' | 'unknown';

/**
 * Clipboard content
 */
export interface ClipboardContent {
  /** Content type */
  type: ClipboardContentType;
  /** Plain text content */
  text?: string;
  /** HTML content */
  html?: string;
  /** RTF content */
  rtf?: string;
  /** Timestamp when content was captured */
  timestamp: number;
}

/**
 * Clipboard change event
 */
export interface ClipboardChangeEvent {
  /** Previous content */
  previousContent?: ClipboardContent;
  /** New content */
  newContent: ClipboardContent;
  /** Whether content changed */
  changed: boolean;
}

/**
 * Clipboard monitor configuration
 */
export interface ClipboardMonitorConfig {
  /** Polling interval in milliseconds */
  pollingInterval?: number;
  /** Debounce delay in milliseconds */
  debounceDelay?: number;
  /** Enable auto-processing */
  autoProcess?: boolean;
  /** Minimum text length to process */
  minTextLength?: number;
  /** Maximum text length to process */
  maxTextLength?: number;
  /** Content types to monitor */
  monitorTypes?: ClipboardContentType[];
}

/**
 * Default clipboard monitor configuration
 */
export const DEFAULT_CLIPBOARD_CONFIG: ClipboardMonitorConfig = {
  pollingInterval: 500,
  debounceDelay: 300,
  autoProcess: true,
  minTextLength: 3,
  maxTextLength: 10000,
  monitorTypes: ['text']
};

/**
 * Clipboard monitor state
 */
export type ClipboardMonitorState = 'idle' | 'monitoring' | 'processing' | 'paused' | 'error';

/**
 * Clipboard error
 */
export class ClipboardError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'ClipboardError';
  }
}

