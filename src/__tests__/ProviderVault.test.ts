import { KeyName, validKeyChanges } from '../core/ProviderKeys';
import { ProviderVault } from '../services/ProviderVault';

describe('ProviderVault', () => {
  const records = new Map<KeyName, string>();
  let invalidReadback = false;
  const vault = new ProviderVault(name => ({
    getPassword: () => records.get(name) ?? null,
    setPassword: value => {
      if (invalidReadback && name === 'gemini') return;
      records.set(name, value);
    },
    deleteCredential: () => records.delete(name),
  }));

  beforeEach(() => {
    records.clear();
    invalidReadback = false;
  });

  it('keeps each provider independent and returns only presence and source', () => {
    vault.update({ google: 'cloud', openai: 'first', deepseek: 'other' });
    vault.update({ openai: 'second', anthropic: 'test', gemini: 'model', deepseek: null });
    expect(vault.status({ openai: 'fallback', deepseek: 'env' })).toEqual({
      google: 'saved', gemini: 'saved', anthropic: 'saved', openai: 'saved', deepseek: 'environment',
    });
    expect(vault.read('openai')).toBe('second');
    expect(vault.read('google')).toBe('cloud');
    expect(vault.read('gemini')).toBe('model');
    expect(vault.read('deepseek')).toBeNull();
  });

  it('rolls back previous writes when verification fails', () => {
    vault.update({ openai: 'before' });
    invalidReadback = true;
    expect(() => vault.update({ openai: 'after', gemini: 'bad' })).toThrow('system keyring');
    expect(vault.read('openai')).toBe('before');
    expect(vault.read('gemini')).toBeNull();
  });

  it('retries migrations safely without replacing a different stored key', () => {
    vault.update({ google: 'first' }, true);
    vault.update({ google: 'first' }, true);
    expect(() => vault.update({ google: 'second' }, true)).toThrow('system keyring');
    expect(vault.read('google')).toBe('first');
  });

  it('rejects unknown providers and malformed keys', () => {
    for (const value of [[], null, { unknown: 'a' }, { openai: '' }, { openai: 'a\nb' },
      { gemini: 1 }, { deepseek: 'a'.repeat(8193) }]) {
      expect(validKeyChanges(value)).toBe(false);
    }
  });
});
