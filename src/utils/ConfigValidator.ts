/**
 * Configuration validation utilities
 */

import { AppConfig, TranslationServiceConfig, GrammarServiceConfig, ClipboardConfig, AppPreferences, LanguageDetectionConfig, ShortcutsConfig } from '../core/types/ConfigTypes';
import { isProvider } from '../core/ProviderKeys';
import { DEFAULT_CONFIG } from '../core/constants/DefaultConfig';

function isBoundedString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

/**
 * Validates a target language code
 */
export function validateTargetLanguage(lang: unknown): lang is string {
  return typeof lang === 'string' && lang.length >= 2 && lang.length <= 5;
}

/**
 * Validates a translation service configuration
 */
export function validateTranslationServiceConfig(config: unknown): config is TranslationServiceConfig {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const service = config as Record<string, unknown>;
  
  return isProvider(service.provider) && typeof service.enabled === 'boolean'
    && Object.keys(service).every((key) => ['provider', 'enabled'].includes(key));
}

/**
 * Validates a grammar service configuration
 */
export function validateGrammarServiceConfig(config: unknown): config is GrammarServiceConfig {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const service = config as Record<string, unknown>;
  
  if (service.provider !== DEFAULT_CONFIG.grammarService.provider ||
      service.endpoint !== DEFAULT_CONFIG.grammarService.endpoint ||
      Object.keys(service).some((key) => !['provider', 'enabled', 'endpoint', 'strictness'].includes(key))) {
    return false;
  }

  if (typeof service.enabled !== 'boolean') {
    return false;
  }
  
  if (typeof service.strictness !== 'number' || service.strictness < 1 || service.strictness > 5) {
    return false;
  }

  return true;
}

/**
 * Validates a clipboard configuration
 */
export function validateClipboardConfig(config: unknown): config is ClipboardConfig {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const clipboard = config as Record<string, unknown>;
  
  if (typeof clipboard.enabled !== 'boolean') return false;
  if (typeof clipboard.autoProcess !== 'boolean') return false;
  if (typeof clipboard.pollingInterval !== 'number' || clipboard.pollingInterval < 50) return false;
  if (typeof clipboard.debounceDelay !== 'number' || clipboard.debounceDelay < 0) return false;
  if (typeof clipboard.minTextLength !== 'number' || clipboard.minTextLength < 0) return false;
  if (
    typeof clipboard.maxTextLength !== 'number' ||
    clipboard.maxTextLength < clipboard.minTextLength
  ) return false;
  
  return true;
}

/**
 * Validates language detection configuration
 */
export function validateLanguageDetectionConfig(config: unknown): config is LanguageDetectionConfig {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const detection = config as Record<string, unknown>;
  
  if (typeof detection.confidenceThreshold !== 'number' || 
      detection.confidenceThreshold < 0 || 
      detection.confidenceThreshold > 1) {
    return false;
  }
  
  if (typeof detection.minTextLength !== 'number' || detection.minTextLength < 1) {
    return false;
  }
  
  if (!Array.isArray(detection.whitelist) || detection.whitelist.length > 100) return false;
  if (!Array.isArray(detection.blacklist) || detection.blacklist.length > 100) return false;
  if (!detection.whitelist.every(validateTargetLanguage)) return false;
  if (!detection.blacklist.every(validateTargetLanguage)) return false;
  
  return true;
}

/**
 * Validates application preferences
 */
export function validateAppPreferences(config: unknown): config is AppPreferences {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const prefs = config as Record<string, unknown>;
  
  const validLogLevels = ['error', 'warn', 'info', 'debug'];
  if (typeof prefs.logLevel !== 'string' || !validLogLevels.includes(prefs.logLevel)) {
    return false;
  }
  
  if (typeof prefs.showNotifications !== 'boolean') return false;
  if (typeof prefs.startOnBoot !== 'boolean') return false;
  if (typeof prefs.startMinimized !== 'boolean') return false;
  if (typeof prefs.minimizeToTray !== 'boolean') return false;
  
  return true;
}

/**
 * Validates the complete application configuration
 */
export function validateAppConfig(config: unknown): config is AppConfig {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const appConfig = config as Record<string, unknown>;
  
  if (!validateTargetLanguage(appConfig.targetLanguage)) return false;
  if (!validateTranslationServiceConfig(appConfig.translationService)) return false;
  if (!validateGrammarServiceConfig(appConfig.grammarService)) return false;
  if (!validateClipboardConfig(appConfig.clipboard)) return false;
  if (!validateLanguageDetectionConfig(appConfig.languageDetection)) return false;
  if (!validateShortcutsConfig(appConfig.shortcuts)) return false;
  if (!validateAppPreferences(appConfig.preferences)) return false;
  if (typeof appConfig.version !== 'string') return false;
  
  return true;
}

/**
 * Validates shortcuts configuration
 */
export function validateShortcutsConfig(config: unknown): config is ShortcutsConfig {
  if (typeof config !== 'object' || config === null) {
    return false;
  }

  const shortcuts = config as Record<string, unknown>;
  
  if (!isBoundedString(shortcuts.triggerTranslation, 128)) return false;
  if (!isBoundedString(shortcuts.toggleMonitoring, 128)) return false;
  if (!isBoundedString(shortcuts.toggleWindow, 128)) return false;
  
  return true;
}

function isObject(item: unknown): item is Record<string, unknown> {
  return item !== null && typeof item === 'object' && !Array.isArray(item);
}

/**
 * Validates and normalizes a configuration object, applying defaults for missing fields
 */
export function normalizeConfig(partialConfig: unknown): AppConfig {
  if (typeof partialConfig !== 'object' || partialConfig === null) {
    return { ...DEFAULT_CONFIG };
  }

  const config = partialConfig as Record<string, unknown>;
  const translation = isObject(config.translationService)
    ? config.translationService
    : {};
  const clipboard = isObject(config.clipboard) ? config.clipboard : {};
  const preferences = isObject(config.preferences) ? config.preferences : {};
  const legacyTargetLanguage = isObject(config.targetLanguage)
    ? config.targetLanguage.code
    : undefined;
  const provider = translation.provider ?? DEFAULT_CONFIG.translationService.provider;
  if (!isProvider(provider)) throw new Error('Unknown translation provider');
  const grammar = isObject(config.grammarService) ? config.grammarService : {};
  const detection = isObject(config.languageDetection) ? config.languageDetection : {};

  // Deep merge with defaults
  const result: AppConfig = {
    targetLanguage: typeof config.targetLanguage === 'string'
      ? config.targetLanguage
      : typeof legacyTargetLanguage === 'string'
        ? legacyTargetLanguage
        : DEFAULT_CONFIG.targetLanguage,
    
    translationService: {
      provider,
      enabled: typeof translation.enabled === 'boolean'
        ? translation.enabled : DEFAULT_CONFIG.translationService.enabled,
    },

    grammarService: {
      ...DEFAULT_CONFIG.grammarService,
      enabled: typeof grammar.enabled === 'boolean' ? grammar.enabled : DEFAULT_CONFIG.grammarService.enabled,
      strictness: typeof grammar.strictness === 'number' ? grammar.strictness : DEFAULT_CONFIG.grammarService.strictness,
    },

    clipboard: {
      enabled: typeof clipboard.enabled === 'boolean'
        ? clipboard.enabled
        : DEFAULT_CONFIG.clipboard.enabled,
      autoProcess: typeof clipboard.autoProcess === 'boolean'
        ? clipboard.autoProcess
        : DEFAULT_CONFIG.clipboard.autoProcess,
      pollingInterval: typeof clipboard.pollingInterval === 'number'
        ? clipboard.pollingInterval
        : DEFAULT_CONFIG.clipboard.pollingInterval,
      debounceDelay: typeof clipboard.debounceDelay === 'number'
        ? clipboard.debounceDelay
        : typeof clipboard.debounceMs === 'number'
          ? clipboard.debounceMs
          : DEFAULT_CONFIG.clipboard.debounceDelay,
      minTextLength: typeof clipboard.minTextLength === 'number'
        ? clipboard.minTextLength
        : DEFAULT_CONFIG.clipboard.minTextLength,
      maxTextLength: typeof clipboard.maxTextLength === 'number'
        ? clipboard.maxTextLength
        : DEFAULT_CONFIG.clipboard.maxTextLength,
    },
    
    languageDetection: {
      ...DEFAULT_CONFIG.languageDetection,
      ...Object.fromEntries(Object.entries(detection).filter(([name]) =>
        Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG.languageDetection, name))),
    },

    shortcuts: isObject(config.shortcuts)
      ? {
          // Only include valid shortcut fields, remove deprecated ones
          triggerTranslation: typeof (config.shortcuts as Record<string, unknown>).triggerTranslation === 'string'
            ? (config.shortcuts as Record<string, unknown>).triggerTranslation as string
            : DEFAULT_CONFIG.shortcuts.triggerTranslation,
          toggleMonitoring: typeof (config.shortcuts as Record<string, unknown>).toggleMonitoring === 'string'
            ? (config.shortcuts as Record<string, unknown>).toggleMonitoring as string
            : DEFAULT_CONFIG.shortcuts.toggleMonitoring,
          toggleWindow: typeof (config.shortcuts as Record<string, unknown>).toggleWindow === 'string'
            ? (config.shortcuts as Record<string, unknown>).toggleWindow as string
            : DEFAULT_CONFIG.shortcuts.toggleWindow,
        }
      : { ...DEFAULT_CONFIG.shortcuts },
    
    preferences: {
      showNotifications: typeof preferences.showNotifications === 'boolean'
        ? preferences.showNotifications
        : typeof clipboard.showNotifications === 'boolean'
          ? clipboard.showNotifications
          : DEFAULT_CONFIG.preferences.showNotifications,
      startMinimized: typeof preferences.startMinimized === 'boolean'
        ? preferences.startMinimized
        : typeof clipboard.startMinimized === 'boolean'
          ? clipboard.startMinimized
          : DEFAULT_CONFIG.preferences.startMinimized,
      minimizeToTray: typeof preferences.minimizeToTray === 'boolean'
        ? preferences.minimizeToTray
        : typeof clipboard.minimizeToTray === 'boolean'
          ? clipboard.minimizeToTray
          : DEFAULT_CONFIG.preferences.minimizeToTray,
      startOnBoot: typeof preferences.startOnBoot === 'boolean'
        ? preferences.startOnBoot
        : DEFAULT_CONFIG.preferences.startOnBoot,
      logLevel: typeof preferences.logLevel === 'string'
        ? preferences.logLevel as AppPreferences['logLevel']
        : DEFAULT_CONFIG.preferences.logLevel,
    },
    
    version: DEFAULT_CONFIG.version,
  };

  return result;
}
