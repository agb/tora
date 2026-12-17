import { FormEvent, useEffect, useState } from 'react';
import { isProvider, KeyChanges, KeyStatus, PROVIDERS, usesModelCorrection, validKeyChanges } from '../core/ProviderKeys';
import type { AppConfig } from '../core/types/ConfigTypes';
import ShortcutSettings from './components/ShortcutSettings';
import type { ShortcutSaveResult } from './components/ShortcutRecorder';

const LANGUAGES = [
  ['tr', 'Turkish'], ['en', 'English'], ['de', 'German'], ['fr', 'French'],
  ['es', 'Spanish'], ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'],
  ['pt', 'Portuguese'], ['ru', 'Russian'],
] as const;

export default function SettingsApp() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [changes, setChanges] = useState<KeyChanges>({});
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const refreshStatus = async () => {
    try {
      setStatus(await window.toratext.config.keyStatus());
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  };

  useEffect(() => {
    void window.toratext.config.get().then(setConfig);
    void refreshStatus();
    return window.toratext.on('config-changed', (next) => {
      setConfig((current) => current ? { ...current, shortcuts: next.shortcuts } : next);
    });
  }, []);

  if (!config) {
    return <main className="settings-shell"><p className="loading">Loading.</p></main>;
  }

  const setClipboard = <K extends keyof AppConfig['clipboard']>(
    key: K,
    value: AppConfig['clipboard'][K],
  ) => setConfig({ ...config, clipboard: { ...config.clipboard, [key]: value } });

  const setPreference = <K extends keyof AppConfig['preferences']>(
    key: K,
    value: AppConfig['preferences'][K],
  ) => setConfig({ ...config, preferences: { ...config.preferences, [key]: value } });

  const keyName = PROVIDERS[config.translationService.provider].key;
  const grammarService = usesModelCorrection(config.targetLanguage)
    ? config.translationService.provider === 'google' ? 'choose an AI model' : PROVIDERS[config.translationService.provider].label
    : 'LanguageTool';
  const removing = changes[keyName] === null;
  const saved = status?.[keyName] === 'saved';

  const changeKey = (value: string | null) => {
    const next = { ...changes };
    if (value === '') delete next[keyName];
    else next[keyName] = value;
    setChanges(next);
    setMessage('');
  };

  const persist = async (reset: boolean) => {
    if (reset && !window.confirm('Restore defaults and remove all saved API keys?')) return;
    if (!reset && !validKeyChanges(changes)) {
      setMessage('Check API keys for spaces or invalid characters.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const result = reset
        ? await window.toratext.config.reset()
        : await window.toratext.config.update(config, changes);
      setConfig(result.config);
      setChanges({});
      setMessage(result.shortcutFailures.length > 0
        ? `Saved. Unavailable shortcuts: ${result.shortcutFailures.join(', ')}`
        : reset ? 'Defaults restored' : 'Saved');
    } catch {
      setMessage('Save failed. Check the system keyring and file permissions.');
    } finally {
      await refreshStatus();
      setSaving(false);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    void persist(false);
  };

  const saveShortcut = async (
    key: keyof AppConfig['shortcuts'],
    accelerator: string,
  ): Promise<ShortcutSaveResult> => {
    const result = await window.toratext.shortcuts.update(key, accelerator);
    setConfig((current) => current
      ? { ...current, shortcuts: result.config.shortcuts }
      : result.config);
    return { success: result.success, error: result.error };
  };

  return (
    <main className="settings-shell">
      <header>
        <div>
          <p className="kicker">TORA</p>
          <h1>Settings</h1>
        </div>
        <button className="quiet" type="button" onClick={() => window.toratext.window.closeSettings()}>
          Close
        </button>
      </header>

      <form onSubmit={save}>
        <section>
          <h2>Translation</h2>
          <label>
            <span>Target language</span>
            <select value={config.targetLanguage} onChange={(event) => setConfig({ ...config, targetLanguage: event.target.value })}>
              {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label>
            <span>Provider</span>
            <select
              value={config.translationService.provider}
              disabled={saving}
              onChange={(event) => {
                const provider = event.target.value;
                if (isProvider(provider)) {
                  setConfig({ ...config, translationService: { ...config.translationService, provider } });
                }
              }}
            >
              {Object.entries(PROVIDERS).map(([id, { label }]) =>
                <option key={id} value={id}>{label}</option>
              )}
            </select>
          </label>
          <div className="key-row">
            <label htmlFor="provider-key">API key</label>
            <div className="key-input">
              <input
                id="provider-key"
                type="password"
                value={changes[keyName] ?? ''}
                disabled={saving || removing}
                autoComplete="off"
                spellCheck={false}
                maxLength={8192}
                placeholder={removing ? 'Removed on save' : saved ? 'Saved in system keyring'
                  : status?.[keyName] === 'environment' ? 'Using environment key' : 'Required for translation'}
                onChange={(event) => changeKey(event.target.value.trim())}
              />
              {saved && (
                <button type="button" className="quiet" disabled={saving}
                  onClick={() => changeKey(removing ? '' : null)}>
                  {removing ? 'Undo' : 'Remove'}
                </button>
              )}
            </div>
          </div>
          {unavailable && (
            <p role="alert" className="key-error">
              System keyring unavailable. Unlock it to manage API keys.
              <button type="button" className="quiet" onClick={refreshStatus}>Retry</button>
            </p>
          )}
          <Check
            label={`Grammar correction · ${grammarService}`}
            checked={config.grammarService.enabled}
            onChange={(enabled) => setConfig({ ...config, grammarService: { ...config.grammarService, enabled } })}
          />
        </section>

        <section>
          <h2>Clipboard</h2>
          <Check label="Monitoring" checked={config.clipboard.enabled} onChange={(value) => setClipboard('enabled', value)} />
          <Check label="Double-copy trigger" checked={config.clipboard.autoProcess} onChange={(value) => setClipboard('autoProcess', value)} />
          <div className="split">
            <label>
              <span>Minimum length</span>
              <input type="number" min="1" max="10000" value={config.clipboard.minTextLength} onChange={(event) => setClipboard('minTextLength', Number(event.target.value))} />
            </label>
            <label>
              <span>Maximum length</span>
              <input type="number" min="1" max="100000" value={config.clipboard.maxTextLength} onChange={(event) => setClipboard('maxTextLength', Number(event.target.value))} />
            </label>
          </div>
        </section>

        <section>
          <h2>Desktop</h2>
          <Check label="Show error notifications" checked={config.preferences.showNotifications} onChange={(value) => setPreference('showNotifications', value)} />
          <Check label="Start with system" checked={config.preferences.startOnBoot} onChange={(value) => setPreference('startOnBoot', value)} />
          <Check label="Start hidden" checked={config.preferences.startMinimized} onChange={(value) => setPreference('startMinimized', value)} />
          <Check label="Close to tray" checked={config.preferences.minimizeToTray} onChange={(value) => setPreference('minimizeToTray', value)} />
        </section>

        <ShortcutSettings shortcuts={config.shortcuts} onSave={saveShortcut} />

        <div className="actions">
          <span role="status">{message}</span>
          <button className="quiet" type="button" disabled={saving} onClick={() => persist(true)}>Reset</button>
          <button className="primary" type="submit" disabled={saving}>{saving ? 'Saving' : 'Save'}</button>
        </div>
      </form>
    </main>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="check">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}
