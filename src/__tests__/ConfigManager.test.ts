/**
 * Unit tests for ConfigManager
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigManager, getConfigManager } from '../core/ConfigManager';
import { AppConfig } from '../core/types/ConfigTypes';
import { DEFAULT_CONFIG } from '../core/constants/DefaultConfig';

describe('ConfigManager', () => {
  let testConfigDir: string;
  let configManager: ConfigManager;

  beforeEach(() => {
    // Create a temporary test directory
    testConfigDir = path.join(os.tmpdir(), `tora-text-test-${Date.now()}`);
    fs.mkdirSync(testConfigDir, { recursive: true });
    // Reset singleton before each test
    ConfigManager.resetInstance();
    configManager = new ConfigManager(testConfigDir);
  });

  afterEach(() => {
    // Clean up test directory
    if (fs.existsSync(testConfigDir)) {
      fs.rmSync(testConfigDir, { recursive: true, force: true });
    }
    // Reset singleton after each test
    ConfigManager.resetInstance();
  });

  describe('Initialization', () => {
    it('should create config file with defaults if it does not exist', () => {
      const configPath = path.join(testConfigDir, 'app.config.json');
      expect(fs.existsSync(configPath)).toBe(true);
      
      const config = configManager.getConfig();
      expect(config.targetLanguage).toBe('tr');
    });

    it('should load existing configuration file', () => {
      const configPath = path.join(testConfigDir, 'app.config.json');
      const customConfig: AppConfig = {
        ...DEFAULT_CONFIG,
        targetLanguage: 'en'
      };
      fs.writeFileSync(configPath, JSON.stringify(customConfig, null, 2));

      const newManager = new ConfigManager(testConfigDir);
      const config = newManager.getConfig();
      expect(config.targetLanguage).toBe('en');
    });

    it('should use defaults when config file is invalid JSON', () => {
      const configPath = path.join(testConfigDir, 'app.config.json');
      fs.writeFileSync(configPath, '{ invalid json }');

      const newManager = new ConfigManager(testConfigDir);
      const config = newManager.getConfig();
      expect(config.targetLanguage).toBe('tr');
    });

    it('should migrate the v1 config shape without losing its provider key', async () => {
      const configPath = path.join(testConfigDir, 'app.config.json');
      fs.writeFileSync(configPath, JSON.stringify({
        targetLanguage: { code: 'en', name: 'English' },
        translationService: {
          provider: 'google',
          apiKey: 'legacy-google-key',
          enabled: true,
        },
        clipboard: {
          enabled: true,
          debounceMs: 450,
          showNotifications: false,
          startMinimized: true,
          minimizeToTray: false,
        },
        version: '1.0.0',
      }));

      const manager = new ConfigManager(testConfigDir);
      const migrated = manager.getConfig();
      expect(migrated.targetLanguage).toBe('en');
      expect(migrated.translationService).not.toHaveProperty('apiKey');
      const store = jest.fn().mockResolvedValue(undefined);
      await manager.migrateKeys(store);
      expect(store).toHaveBeenCalledWith({ google: 'legacy-google-key' });
      expect(fs.readFileSync(configPath, 'utf8').includes('legacy-google-key')).toBe(false);
      await new ConfigManager(testConfigDir).migrateKeys(store);
      expect(store).toHaveBeenCalledTimes(1);
      expect(migrated.clipboard.debounceDelay).toBe(450);
      expect(migrated.preferences).toMatchObject({
        showNotifications: false,
        startMinimized: true,
        minimizeToTray: false,
      });
      expect(migrated.clipboard).not.toHaveProperty('showNotifications');
      expect(migrated.clipboard).not.toHaveProperty('startMinimized');
      expect(migrated.clipboard).not.toHaveProperty('minimizeToTray');
      expect(migrated.version).toBe(DEFAULT_CONFIG.version);
    });

    it('should migrate only the previous default shortcuts', () => {
      const configPath = path.join(testConfigDir, 'app.config.json');
      fs.writeFileSync(configPath, JSON.stringify({
        ...DEFAULT_CONFIG,
        shortcuts: {
          triggerTranslation: 'CmdOrCtrl+Alt+9',
          toggleMonitoring: 'CmdOrCtrl+Shift+M',
          toggleWindow: 'CmdOrCtrl+Shift+W',
        },
      }));

      const migrated = new ConfigManager(testConfigDir).getConfig();
      expect(migrated.shortcuts).toEqual({
        triggerTranslation: 'CmdOrCtrl+Alt+9',
        toggleMonitoring: DEFAULT_CONFIG.shortcuts.toggleMonitoring,
        toggleWindow: DEFAULT_CONFIG.shortcuts.toggleWindow,
      });

      const persisted: unknown = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      expect(persisted).toMatchObject({ shortcuts: migrated.shortcuts });
    });

    it('should migrate the interim four-key defaults', () => {
      const configPath = path.join(testConfigDir, 'app.config.json');
      fs.writeFileSync(configPath, JSON.stringify({
        ...DEFAULT_CONFIG,
        shortcuts: {
          triggerTranslation: 'CmdOrCtrl+Alt+Shift+T',
          toggleMonitoring: 'CmdOrCtrl+Alt+Shift+M',
          toggleWindow: 'CmdOrCtrl+Alt+Shift+W',
        },
      }));

      const migrated = new ConfigManager(testConfigDir).getConfig();
      expect(migrated.shortcuts).toEqual(DEFAULT_CONFIG.shortcuts);
    });
  });

  describe('Configuration Access', () => {
    it('should return a copy of the configuration', () => {
      const config1 = configManager.getConfig();
      const config2 = configManager.getConfig();
      
      expect(config1).toEqual(config2);
      expect(config1).not.toBe(config2); // Different objects
    });

    it('should get value by path', () => {
      const lang = configManager.getValue('targetLanguage');
      expect(lang).toBe('tr');
      
      const enabled = configManager.getValue('clipboard.enabled');
      expect(enabled).toBe(true);
    });

    it('should return undefined for invalid path', () => {
      const value = configManager.getValue('invalid.path');
      expect(value).toBeUndefined();
    });
  });

  describe('Configuration Updates', () => {
    it('should update configuration and save to file', () => {
      const updates: Partial<AppConfig> = {
        targetLanguage: 'en'
      };
      
      configManager.updateConfig(updates);
      
      const config = configManager.getConfig();
      expect(config.targetLanguage).toBe('en');
      
      // Verify file was updated
      const configPath = path.join(testConfigDir, 'app.config.json');
      const fileContent = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      expect(fileContent.targetLanguage).toBe('en');
    });

    it('should update value by path', () => {
      configManager.updateValue('targetLanguage', 'en');
      
      const lang = configManager.getValue('targetLanguage');
      expect(lang).toBe('en');
      
      const config = configManager.getConfig();
      expect(config.targetLanguage).toBe('en');
    });

    it('should reset to defaults', () => {
      // First update config
      configManager.updateValue('targetLanguage', 'en');
      expect(configManager.getConfig().targetLanguage).toBe('en');
      
      // Reset to defaults
      configManager.resetToDefaults();
      expect(configManager.getConfig().targetLanguage).toBe('tr');
    });

    it('should deep merge nested objects', () => {
      const updates: Partial<AppConfig> = {
        clipboard: {
          ...DEFAULT_CONFIG.clipboard,
          autoProcess: false
        }
      };
      
      configManager.updateConfig(updates);
      
      const config = configManager.getConfig();
      expect(config.clipboard.autoProcess).toBe(false);
      expect(config.clipboard.enabled).toBe(true); // Other properties should be preserved
    });

    it('should preserve shortcut fields during a partial shortcut change', () => {
      configManager.updateConfig({
        shortcuts: {
          ...DEFAULT_CONFIG.shortcuts,
          triggerTranslation: 'CmdOrCtrl+Alt+T',
        },
      });

      const config = configManager.getConfig();
      expect(config.shortcuts.triggerTranslation).toBe('CmdOrCtrl+Alt+T');
      expect(config.shortcuts.toggleMonitoring).toBe(DEFAULT_CONFIG.shortcuts.toggleMonitoring);
    });

    it('blocks all writes while an existing credential still needs migration', async () => {
      const file = configManager.getConfigPath();
      const raw = JSON.stringify({
        translationService: { provider: 'chatgpt', apiKey: 'old', apiKeys: { openai: 'current', google: 'cloud' } },
        grammarService: { apiKey: 'grammar' },
        shortcuts: { triggerTranslation: 'CmdOrCtrl+Shift+T' },
      });
      fs.writeFileSync(file, raw);
      configManager.load();
      const fail = jest.fn().mockRejectedValue(new Error('locked'));
      await expect(configManager.migrateKeys(fail)).rejects.toThrow('locked');
      expect(fail).toHaveBeenCalledWith({ openai: 'current', google: 'cloud', languagetool: 'grammar' });
      expect(() => configManager.save()).toThrow('migration');
      expect(() => configManager.updateValue('targetLanguage', 'ja')).toThrow('migration');
      expect(() => configManager.resetToDefaults()).toThrow('migration');
      expect(fs.readFileSync(file, 'utf8') === raw).toBe(true);
      await configManager.migrateKeys(async () => undefined);
      expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(DEFAULT_CONFIG);
    });

    it('does not discard an unmappable legacy provider key', () => {
      const raw = JSON.stringify({ translationService: { provider: 'unknown', apiKey: 'legacy' } });
      fs.writeFileSync(configManager.getConfigPath(), raw);
      expect(() => new ConfigManager(testConfigDir)).toThrow('Cannot migrate');
      expect(fs.readFileSync(configManager.getConfigPath(), 'utf8') === raw).toBe(true);
    });

    it('refuses secret writes through ordinary configuration paths', () => {
      for (const name of ['translationService.apiKey', 'translationService.apiKeys.openai', 'grammarService.apiKey']) {
        expect(() => configManager.updateValue(name, 'dummy')).toThrow('secure storage');
      }
      expect(configManager.getConfig()).toEqual(DEFAULT_CONFIG);
    });

    it('should reject invalid clipboard limits', () => {
      expect(() => configManager.updateConfig({
        clipboard: {
          ...DEFAULT_CONFIG.clipboard,
          minTextLength: 100,
          maxTextLength: 10,
        },
      })).toThrow('invalid values');
    });
  });

  describe('Change Events', () => {
    it('should emit change events when configuration is updated', () => {
      const changeEvents: Array<{ path: string; oldValue: unknown; newValue: unknown }> = [];
      
      configManager.onChange((event) => {
        changeEvents.push(event);
      });
      
      configManager.updateValue('targetLanguage', 'en');
      
      expect(changeEvents.length).toBeGreaterThan(0);
      const langChange = changeEvents.find(e => e.path === 'targetLanguage');
      expect(langChange).toBeDefined();
      expect(langChange?.oldValue).toBe('tr');
      expect(langChange?.newValue).toBe('en');
    });

    it('should allow removing change listeners', () => {
      const changeEvents: Array<{ path: string; oldValue: unknown; newValue: unknown }> = [];
      
      const listener = (event: { path: string; oldValue: unknown; newValue: unknown }) => {
        changeEvents.push(event);
      };
      
      configManager.onChange(listener);
      configManager.updateValue('targetLanguage', 'en');
      expect(changeEvents.length).toBeGreaterThan(0);
      
      changeEvents.length = 0; // Clear events
      configManager.removeChangeListener(listener);
      configManager.updateValue('targetLanguage', 'fr');
      
      expect(changeEvents.length).toBe(0);
    });
  });

  describe('File Operations', () => {
    it('should return correct config path', () => {
      const configPath = configManager.getConfigPath();
      expect(configPath).toBe(path.join(testConfigDir, 'app.config.json'));
    });

    it('should return correct config directory', () => {
      const configDir = configManager.getConfigDir();
      expect(configDir).toBe(testConfigDir);
    });

    it('should save configuration to file', () => {
      configManager.updateValue('targetLanguage', 'en');
      
      const configPath = path.join(testConfigDir, 'app.config.json');
      expect(fs.existsSync(configPath)).toBe(true);
      
      const fileContent = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      expect(fileContent.targetLanguage).toBe('en');
    });

    it('should restrict local configuration permissions', () => {
      if (process.platform === 'win32') return;

      const configMode = fs.statSync(configManager.getConfigPath()).mode & 0o777;
      const directoryMode = fs.statSync(configManager.getConfigDir()).mode & 0o777;

      expect(configMode).toBe(0o600);
      expect(directoryMode).toBe(0o700);
    });
  });

  describe('Singleton', () => {
    it('should return the same instance when using getInstance', () => {
      ConfigManager.resetInstance();
      const instance1 = ConfigManager.getInstance(testConfigDir);
      const instance2 = ConfigManager.getInstance(testConfigDir);
      
      expect(instance1).toBe(instance2);
    });

    it('should return the same instance when using getConfigManager', () => {
      ConfigManager.resetInstance();
      const instance1 = getConfigManager(testConfigDir);
      const instance2 = getConfigManager(testConfigDir);
      
      expect(instance1).toBe(instance2);
    });
  });

  describe('Validation', () => {
    it('should validate and normalize partial configuration', () => {
      const partialConfig = {
        targetLanguage: 'en'
      };
      
      const configPath = path.join(testConfigDir, 'app.config.json');
      fs.writeFileSync(configPath, JSON.stringify(partialConfig, null, 2));
      
      const newManager = new ConfigManager(testConfigDir);
      const config = newManager.getConfig();
      
      // Should have all required fields with defaults
      expect(config.targetLanguage).toBe('en');
      expect(config.translationService).toBeDefined();
      expect(config.grammarService).toBeDefined();
      expect(config.clipboard).toBeDefined();
      expect(config.preferences).toBeDefined();
      expect(config.languageDetection).toBeDefined();
    });

    it.each(['free', 'paid'])('drops the legacy %s tier without losing settings', userType => {
      const pathToConfig = path.join(testConfigDir, 'app.config.json');
      const config = { ...DEFAULT_CONFIG, targetLanguage: 'es' };
      fs.writeFileSync(pathToConfig, JSON.stringify({ ...config, userType, version: '1.1.0' }));
      const manager = new ConfigManager(testConfigDir);
      expect(manager.getConfig()).toEqual(config);
      manager.save();
      expect(JSON.parse(fs.readFileSync(pathToConfig, 'utf8'))).toEqual(config);
    });
  });
});
