export const PROVIDERS = {
  chatgpt: { key: 'openai', label: 'OpenAI' },
  deepseek: { key: 'deepseek', label: 'DeepSeek' },
  anthropic: { key: 'anthropic', label: 'Anthropic' },
  gemini: { key: 'gemini', label: 'Google Gemini' },
  google: { key: 'google', label: 'Google Cloud Translation' },
} as const;

// The public LanguageTool endpoint does not offer Turkish or Korean.
export function usesModelCorrection(language: string): boolean {
  return ['tr', 'ko'].includes(language.toLowerCase());
}

export type Provider = keyof typeof PROVIDERS;
export type TranslationKey = typeof PROVIDERS[Provider]['key'];
export type KeyName = TranslationKey | 'languagetool';
export type KeyChanges = Partial<Record<KeyName, string | null>>;
export type KeyStatus = Partial<Record<KeyName, 'saved' | 'environment'>>;

export const KEY_NAMES: KeyName[] = [
  ...Object.values(PROVIDERS).map(({ key }) => key),
  'languagetool',
];

export function isProvider(value: unknown): value is Provider {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PROVIDERS, value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function validKeyChanges(value: unknown): value is KeyChanges {
  return isRecord(value) && Object.entries(value).every(([name, key]) =>
    KEY_NAMES.includes(name as KeyName) &&
    (key === null || (typeof key === 'string' && /^[!-~]{1,8192}$/.test(key)))
  );
}

/** Only legacy files may contain these fields. Never treat a single key as a global fallback. */
export function legacyKeys(config: unknown): KeyChanges {
  if (!isRecord(config)) return {};
  const translation = isRecord(config.translationService) ? config.translationService : {};
  const grammar = isRecord(config.grammarService) ? config.grammarService : {};
  const keys: KeyChanges = {};
  const provider = translation.provider ?? 'chatgpt';
  if (translation.apiKey) {
    if (!isProvider(provider) || typeof translation.apiKey !== 'string') {
      throw new Error('Invalid legacy translation credential');
    }
    if (translation.apiKey.trim()) keys[PROVIDERS[provider].key] = translation.apiKey.trim();
  }
  if (translation.apiKeys !== undefined) {
    if (!isRecord(translation.apiKeys)) throw new Error('Invalid legacy credentials');
    for (const [name, value] of Object.entries(translation.apiKeys)) {
      if (!value) continue;
      if (typeof value !== 'string' || !Object.values(PROVIDERS).some(item => item.key === name)) {
        throw new Error('Invalid legacy provider credential');
      }
      if (value.trim()) keys[name as TranslationKey] = value.trim();
    }
  }
  if (grammar.apiKey) {
    if (typeof grammar.apiKey !== 'string') throw new Error('Invalid legacy grammar credential');
    if (grammar.apiKey.trim()) keys.languagetool = grammar.apiKey.trim();
  }
  return keys;
}
