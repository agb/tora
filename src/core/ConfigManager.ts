/**
 * Configuration Manager
 * Handles loading, saving, and updating application configuration
 */

import * as fs from 'fs';
import { randomUUID } from 'node:crypto';
import { KeyChanges, legacyKeys, validKeyChanges } from './ProviderKeys';
import * as path from 'path';
import * as os from 'os';
import { AppConfig, ConfigChangeEvent, ShortcutsConfig } from './types/ConfigTypes';
import { DEFAULT_CONFIG } from './constants/DefaultConfig';
import { normalizeConfig, validateAppConfig } from '../utils/ConfigValidator';
import { logger } from '../utils/logger';

const PREVIOUS_DEFAULT_SHORTCUTS: ShortcutsConfig[] = [
  {
    triggerTranslation: 'CmdOrCtrl+Shift+T',
    toggleMonitoring: 'CmdOrCtrl+Shift+M',
    toggleWindow: 'CmdOrCtrl+Shift+W',
  },
  {
    triggerTranslation: 'CmdOrCtrl+Alt+Shift+T',
    toggleMonitoring: 'CmdOrCtrl+Alt+Shift+M',
    toggleWindow: 'CmdOrCtrl+Alt+Shift+W',
  },
];

function migratePreviousDefaultShortcuts(config: AppConfig): boolean {
  let changed = false;
  for (const key of Object.keys(DEFAULT_CONFIG.shortcuts) as Array<keyof ShortcutsConfig>) {
    if (PREVIOUS_DEFAULT_SHORTCUTS.some(
      (previous) => config.shortcuts[key] === previous[key]
    )) {
      config.shortcuts[key] = DEFAULT_CONFIG.shortcuts[key];
      changed = true;
    }
  }
  return changed;
}

/**
 * Configuration Manager class
 */
export class ConfigManager {
  private static instance: ConfigManager | null = null;
  private config: AppConfig;
  private configPath: string;
  private pendingKeys: KeyChanges | null = null;
  private configDir: string;
  private changeListeners: Array<(event: ConfigChangeEvent) => void> = [];

  private cloneConfig(config: AppConfig): AppConfig {
    return structuredClone(config);
  }

  constructor(configDir?: string) {
    // Determine configuration directory
    if (configDir) {
      this.configDir = configDir;
    } else {
      // Use user's home directory with .tora-text subdirectory
      this.configDir = process.env.TORA_DATA_DIR || path.join(os.homedir(), '.tora-text');
    }

    // Configuration file path
    this.configPath = path.join(this.configDir, 'app.config.json');

    // Initialize with default config
    this.config = this.cloneConfig(DEFAULT_CONFIG);

    // Load configuration from file
    this.load();
  }

  /**
   * Get the singleton ConfigManager instance
   */
  public static getInstance(configDir?: string): ConfigManager {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager(configDir);
    }
    return ConfigManager.instance;
  }

  /**
   * Reset the singleton instance (for testing)
   */
  public static resetInstance(): void {
    ConfigManager.instance = null;
  }

  /**
   * Load configuration from file
   */
  public async loadConfig(): Promise<void> {
    this.load();
  }

  /**
   * Load configuration from file (sync)
   */
  public load(): void {
    try {
      // Ensure config directory exists
      if (!fs.existsSync(this.configDir)) {
        fs.mkdirSync(this.configDir, { recursive: true, mode: 0o700 });
        logger.info(`Created configuration directory: ${this.configDir}`);
      }

      // Check if config file exists
      if (fs.existsSync(this.configPath)) {
        const fileContent = fs.readFileSync(this.configPath, 'utf-8');
        const parsedConfig: unknown = JSON.parse(fileContent);
        // Block writes even if a malformed legacy credential cannot be mapped.
        this.pendingKeys = {};
        const keys = legacyKeys(parsedConfig);
        this.pendingKeys = Object.keys(keys).length ? keys : null;

        // Normalize configuration (applies defaults for missing fields)
        const normalized = normalizeConfig(parsedConfig);
        if (!validateAppConfig(normalized)) {
          throw new Error('Configuration contains invalid values');
        }
        this.config = normalized;
        if (migratePreviousDefaultShortcuts(this.config) && !this.pendingKeys) {
          this.save();
        }
        logger.info('Configuration loaded successfully', { path: this.configPath });
      } else {
        // Config file doesn't exist, use defaults and save
        logger.info('Configuration file not found, using defaults', { path: this.configPath });
        this.config = this.cloneConfig(DEFAULT_CONFIG);
        this.save();
      }
    } catch {
      logger.error('Failed to load configuration');
      if (this.pendingKeys) throw new Error('Cannot migrate invalid configuration');
      // Use default configuration on error
      this.config = this.cloneConfig(DEFAULT_CONFIG);
    }
  }

  public async migrateKeys(store: (keys: KeyChanges) => Promise<void>): Promise<void> {
    const keys = this.pendingKeys;
    if (!keys) return;
    if (!validKeyChanges(keys)) throw new Error('Invalid legacy credentials');
    await store(keys);
    this.writeConfig(this.config);
    this.pendingKeys = null;
  }

  public save(): void {
    this.persist(this.config);
  }

  private persist(config: AppConfig): void {
    if (this.pendingKeys) throw new Error('Credential migration is pending');
    this.writeConfig(config);
  }

  private writeConfig(config: AppConfig): void {
    const temporary = `${this.configPath}.${randomUUID()}.tmp`;
    try {
      fs.mkdirSync(this.configDir, { recursive: true, mode: 0o700 });
      if (process.platform !== 'win32') fs.chmodSync(this.configDir, 0o700);
      fs.writeFileSync(temporary, JSON.stringify(config, null, 2), {
        mode: 0o600, flag: 'wx', flush: true,
      });
      fs.renameSync(temporary, this.configPath);
    } catch {
      fs.rmSync(temporary, { force: true });
      throw new Error('Failed to save configuration');
    }
  }

  /**
   * Save configuration to file (async)
   */
  public async saveConfig(): Promise<void> {
    this.save();
  }

  /**
   * Get the current configuration
   */
  public getConfig(): AppConfig {
    return this.cloneConfig(this.config);
  }

  /**
   * Deep merge helper function
   */
  private deepMerge(target: AppConfig, source: Partial<AppConfig>): AppConfig {
    const result: AppConfig = { ...target };
    
    // Simple properties
    if (source.targetLanguage !== undefined) {
      result.targetLanguage = source.targetLanguage;
    }
    
    if (source.version !== undefined) {
      result.version = source.version;
    }
    
    // Deep merge translationService
    if (source.translationService) {
      result.translationService = {
        ...target.translationService,
        ...source.translationService,
      };
    }
    
    // Deep merge grammarService
    if (source.grammarService) {
      result.grammarService = { ...target.grammarService, ...source.grammarService };
    }
    
    // Deep merge clipboard
    if (source.clipboard) {
      result.clipboard = { ...target.clipboard, ...source.clipboard };
    }
    
    // Deep merge languageDetection
    if (source.languageDetection) {
      result.languageDetection = { ...target.languageDetection, ...source.languageDetection };
    }
    
    // Deep merge preferences
    if (source.preferences) {
      result.preferences = { ...target.preferences, ...source.preferences };
    }

    if (source.shortcuts) {
      result.shortcuts = { ...target.shortcuts, ...source.shortcuts };
    }
    
    return result;
  }

  /**
   * Update configuration
   */
  public updateConfig(updates: Partial<AppConfig>): void {
    const oldConfig = this.cloneConfig(this.config);
    
    if ((updates.translationService && ('apiKey' in updates.translationService || 'apiKeys' in updates.translationService)) ||
        (updates.grammarService && 'apiKey' in updates.grammarService)) {
      throw new Error('Credentials must use secure storage');
    }
    // Deep merge updates into existing config
    const nextConfig = normalizeConfig(this.deepMerge(this.config, updates));
    if (!validateAppConfig(nextConfig)) {
      throw new Error('Configuration update contains invalid values');
    }
    this.persist(nextConfig);
    this.config = nextConfig;

    // Emit change events
    this.emitChangeEvents(oldConfig, this.config);
  }

  /**
   * Update a specific configuration value by path
   * Example: updateValue('targetLanguage', 'en')
   */
  public updateValue(configPath: string, value: unknown): void {
    const oldValue = this.getValue(configPath);
    
    if (oldValue === value) {
      return; // No change
    }

    const keys = configPath.split('.');
    const updates: Partial<AppConfig> = {};
    let current: Record<string, unknown> = updates;

    // Build nested update object
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      current[key] = {};
      current = current[key] as Record<string, unknown>;
    }

    // Set the final value
    current[keys[keys.length - 1]] = value;

    // Apply update
    this.updateConfig(updates);

  }

  /**
   * Get a configuration value by path
   * Example: getValue('targetLanguage')
   */
  public getValue(configPath: string): unknown {
    const keys = configPath.split('.');
    let current: unknown = this.config;

    for (const key of keys) {
      if (typeof current !== 'object' || current === null) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[key];
    }

    return current;
  }

  /**
   * Reset configuration to defaults
   */
  public resetToDefaults(): void {
    const oldConfig = this.cloneConfig(this.config);
    this.persist(DEFAULT_CONFIG);
    this.config = this.cloneConfig(DEFAULT_CONFIG);
    this.emitChangeEvents(oldConfig, this.config);
  }

  /**
   * Get configuration file path
   */
  public getConfigPath(): string {
    return this.configPath;
  }

  /**
   * Get configuration directory path
   */
  public getConfigDir(): string {
    return this.configDir;
  }

  /**
   * Add a change listener
   */
  public onChange(listener: (event: ConfigChangeEvent) => void): void {
    this.changeListeners.push(listener);
  }

  /**
   * Remove a change listener
   */
  public removeChangeListener(listener: (event: ConfigChangeEvent) => void): void {
    const index = this.changeListeners.indexOf(listener);
    if (index > -1) {
      this.changeListeners.splice(index, 1);
    }
  }

  /**
   * Emit change events for all changed paths
   */
  private emitChangeEvents(oldConfig: AppConfig, newConfig: AppConfig): void {
    const paths = this.getAllConfigPaths();
    
    for (const configPath of paths) {
      const oldValue = this.getValueFromConfig(oldConfig, configPath);
      const newValue = this.getValueFromConfig(newConfig, configPath);
      
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        this.emitChangeEvent(configPath, oldValue, newValue);
      }
    }
  }

  /**
   * Emit a single change event
   */
  private emitChangeEvent(eventPath: string, oldValue: unknown, newValue: unknown): void {
    const event: ConfigChangeEvent = { path: eventPath, oldValue, newValue };
    for (const listener of this.changeListeners) {
      try {
        listener(event);
      } catch (error) {
        logger.error('Error in configuration change listener', { error });
      }
    }
  }

  /**
   * Get all configuration paths
   */
  private getAllConfigPaths(): string[] {
    return [
      'targetLanguage',
      'translationService.provider',
      'translationService.enabled',
      'grammarService.provider',
      'grammarService.endpoint',
      'grammarService.enabled',
      'grammarService.strictness',
      'clipboard.enabled',
      'clipboard.autoProcess',
      'clipboard.pollingInterval',
      'clipboard.debounceDelay',
      'clipboard.minTextLength',
      'clipboard.maxTextLength',
      'languageDetection.confidenceThreshold',
      'languageDetection.minTextLength',
      'languageDetection.whitelist',
      'languageDetection.blacklist',
      'preferences.showNotifications',
      'preferences.startOnBoot',
      'preferences.startMinimized',
      'preferences.minimizeToTray',
      'preferences.logLevel',
      'shortcuts.triggerTranslation',
      'shortcuts.toggleMonitoring',
      'shortcuts.toggleWindow',
      'version'
    ];
  }

  /**
   * Get value from config object by path
   */
  private getValueFromConfig(config: AppConfig, valuePath: string): unknown {
    const keys = valuePath.split('.');
    let current: unknown = config;

    for (const key of keys) {
      if (typeof current !== 'object' || current === null) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[key];
    }

    return current;
  }
}

// Export singleton instance getter
export function getConfigManager(configDir?: string): ConfigManager {
  return ConfigManager.getInstance(configDir);
}
