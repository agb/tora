/**
 * Default configuration values for the application
 */

import { AppConfig } from '../types/ConfigTypes';

/**
 * Default application configuration
 */
export const DEFAULT_CONFIG: AppConfig = {
  targetLanguage: 'tr',
  translationService: {
    provider: 'chatgpt',
    enabled: true
  },
  grammarService: {
    provider: 'languagetool',
    endpoint: 'https://api.languagetool.org/v2/check',
    enabled: true,
    strictness: 3
  },
  clipboard: {
    enabled: true,
    autoProcess: true,
    pollingInterval: 200,
    debounceDelay: 300,
    minTextLength: 3,
    maxTextLength: 10000
  },
  languageDetection: {
    confidenceThreshold: 0.8,
    minTextLength: 10,
    whitelist: [],
    blacklist: []
  },
  shortcuts: {
    triggerTranslation: 'CmdOrCtrl+Alt+C',
    toggleMonitoring: 'CmdOrCtrl+Alt+M',
    toggleWindow: 'CmdOrCtrl+Alt+W'
  },
  preferences: {
    showNotifications: true,
    startOnBoot: false,
    startMinimized: false,
    minimizeToTray: true,
    logLevel: 'info'
  },
  version: '1.2.0'
};
