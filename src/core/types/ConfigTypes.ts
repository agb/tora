import type { Provider } from '../ProviderKeys';

/**
 * TypeScript interfaces for configuration management
 */

/**
 * Target language configuration
 */
export interface LanguageConfig {
  /** ISO 639-1 language code (e.g., 'tr', 'en') */
  code: string;
  /** Display name of the language */
  name: string;
}

export interface TranslationServiceConfig {
  provider: Provider;
  /** Enable/disable the service */
  enabled: boolean;
}

/**
 * Grammar correction service configuration
 */
export interface GrammarServiceConfig {
  /** Service provider name (e.g., 'languagetool') */
  provider: string;
  /** API endpoint URL */
  endpoint: string;
  /** Enable/disable the service */
  enabled: boolean;
  /** Correction strictness level (1-5, where 5 is strictest) */
  strictness: number;
}

/**
 * Clipboard monitoring configuration
 */
export interface ClipboardConfig {
  /** Enable/disable automatic clipboard monitoring */
  enabled: boolean;
  /** Auto-process clipboard content */
  autoProcess: boolean;
  /** Polling interval in milliseconds */
  pollingInterval: number;
  /** Debounce delay in milliseconds */
  debounceDelay: number;
  /** Minimum text length to process */
  minTextLength: number;
  /** Maximum text length to process */
  maxTextLength: number;
}

/**
 * Language detection configuration
 */
export interface LanguageDetectionConfig {
  /** Confidence threshold for language detection (0-1) */
  confidenceThreshold: number;
  /** Minimum text length for detection */
  minTextLength: number;
  /** Languages to whitelist (empty means all) */
  whitelist: string[];
  /** Languages to blacklist */
  blacklist: string[];
}

/**
 * Keyboard shortcuts configuration
 */
export interface ShortcutsConfig {
  /** Trigger TORA translation */
  triggerTranslation: string;
  /** Toggle clipboard monitoring */
  toggleMonitoring: string;
  /** Show/hide main window */
  toggleWindow: string;
}

/**
 * Application preferences
 */
export interface AppPreferences {
  /** Show desktop notifications */
  showNotifications: boolean;
  /** Start application on system startup */
  startOnBoot: boolean;
  /** Start application minimized to tray */
  startMinimized: boolean;
  /** Minimize to system tray */
  minimizeToTray: boolean;
  /** Log level for application logging */
  logLevel: "error" | "warn" | "info" | "debug";
}

/**
 * Main application configuration
 */
export interface AppConfig {
  /** Target language code (e.g., 'tr', 'en') */
  targetLanguage: string;
  /** Translation service configuration */
  translationService: TranslationServiceConfig;
  /** Grammar correction service configuration */
  grammarService: GrammarServiceConfig;
  /** Clipboard monitoring configuration */
  clipboard: ClipboardConfig;
  /** Language detection configuration */
  languageDetection: LanguageDetectionConfig;
  /** Keyboard shortcuts */
  shortcuts: ShortcutsConfig;
  /** Application preferences */
  preferences: AppPreferences;
  /** Application version */
  version: string;
}

/** Result returned after a renderer changes runtime configuration. */
export interface ConfigMutationResult {
  config: AppConfig;
  /** Human-readable shortcut names Electron could not register. */
  shortcutFailures: string[];
}

export type ShortcutConfigKey = keyof ShortcutsConfig;

export interface ShortcutMutationResult {
  config: AppConfig;
  success: boolean;
  error?: string;
}

/**
 * Configuration change event
 */
export interface ConfigChangeEvent {
  /** Path to the changed configuration key (e.g., 'targetLanguage.code') */
  path: string;
  /** Old value */
  oldValue: unknown;
  /** New value */
  newValue: unknown;
}

export type ShortcutState = 'registered' | 'approved' | 'unavailable' | 'unconfirmed'
  | 'not-approved' | 'remapped' | 'disabled';

export interface ShortcutReport {
  states: Record<ShortcutConfigKey, ShortcutState>;
  gnome: boolean;
}

export const SHORTCUT_TEST_MS = 15000;
