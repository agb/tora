import { DEFAULT_CONFIG } from '../core/constants/DefaultConfig';
import type { AppConfig } from '../core/types/ConfigTypes';
import type { ITranslationService } from '../services/TranslationService';
import { ConfiguredTextProcessor } from '../services/ConfiguredTextProcessor';
import { TranslationServiceFactory } from '../services/TranslationServiceFactory';

const mockService: ITranslationService = {
  translate: jest.fn(),
  translateBatch: jest.fn(),
  isAvailable: () => true,
  getName: () => 'mock',
};

function config(): AppConfig {
  return structuredClone(DEFAULT_CONFIG);
}

describe('ConfiguredTextProcessor', () => {
  afterEach(() => jest.restoreAllMocks());

  it('skips URL-only input before requiring a provider key', async () => {
    const create = jest.spyOn(TranslationServiceFactory, 'create');
    const current = config();

    const result = await new ConfiguredTextProcessor(() => undefined).process(
      current,
      'https://example.com/docs',
    );

    expect(result.action).toBe('skipped');
    expect(result.reason).toBe('Text is mostly URLs');
    expect(create).not.toHaveBeenCalled();
  });

  it('skips code-only input before creating or calling a provider', async () => {
    const create = jest.spyOn(TranslationServiceFactory, 'create');
    const current = config();

    const result = await new ConfiguredTextProcessor(() => undefined).process(
      current,
      'function privateHandler() { return secretValue; }',
    );

    expect(result.action).toBe('skipped');
    expect(result.reason).toBe('Text appears to be code');
    expect(create).not.toHaveBeenCalled();
    expect(mockService.translate).not.toHaveBeenCalled();
  });

  it('uses the selected provider and its own key', async () => {
    const create = jest.spyOn(TranslationServiceFactory, 'create').mockReturnValue(mockService);
    const current = config();
    current.translationService.provider = 'deepseek';


    await new ConfiguredTextProcessor(name => name + '-key').detectLanguage(
      current,
      'This sentence is long enough for reliable language detection.',
    );

    expect(create).toHaveBeenCalledWith('deepseek', expect.objectContaining({ apiKey: 'deepseek-key' }));
  });

  it('rebuilds its pipeline when provider configuration changes', async () => {
    const create = jest.spyOn(TranslationServiceFactory, 'create').mockReturnValue(mockService);
    const processor = new ConfiguredTextProcessor(name => name + '-key');
    const current = config();

    await processor.detectLanguage(current, 'This is the first language detection sentence.');
    current.translationService.provider = 'google';
    await processor.detectLanguage(current, 'This is the second language detection sentence.');

    expect(create).toHaveBeenNthCalledWith(1, 'chatgpt', expect.objectContaining({ apiKey: 'openai-key' }));
    expect(create).toHaveBeenNthCalledWith(2, 'google', expect.objectContaining({ apiKey: 'google-key' }));
  });
});

describe('same-language corrections', () => {
  afterEach(() => jest.restoreAllMocks());
  const input = 'Türkçe yazdığım bu cümlenin yazımını düzeltebilir misiniz?';
  const processor = new ConfiguredTextProcessor(() => 'fixture');
  it.each(['chatgpt', 'deepseek', 'anthropic', 'gemini'] as const)(
    'corrects Turkish using only the selected model %s', async provider => {
      const current = config();
      current.translationService.provider = provider;
      const transport = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({
        choices: [{ message: { content: 'Düzeltildi.' } }],
        content: [{ type: 'text', text: 'Düzeltildi.' }],
        candidates: [{ content: { parts: [{ text: 'Düzeltildi.' }] } }],
      }));
      const result = await processor.process(current, input);
      expect(result.action).toBe('corrected');
      expect(result.processedText).toBe('Düzeltildi.');
      expect(transport).toHaveBeenCalledTimes(1);
      const [url, options] = transport.mock.calls[0];
      expect(String(url)).not.toContain('languagetool');
      expect(String(options?.body).includes('Correct only spelling')).toBe(true);
    });
  it('does not send text to another provider when correction is unsupported or off', async () => {
    const current = config();
    const transport = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected call'));
    current.translationService.provider = 'google';
    expect((await processor.process(current, input)).reason).toContain('select OpenAI');
    current.grammarService.enabled = false;
    current.translationService.provider = 'deepseek';
    expect((await processor.process(current, input)).reason).toContain('off');
    expect(transport).not.toHaveBeenCalled();
  });
  it('keeps supported corrections on LanguageTool', async () => {
    const current = config();
    current.targetLanguage = 'en';
    const transport = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({
      language: { code: 'en-US' }, matches: [],
    }));
    await processor.process(current, 'A long English sentence for checking the original language route.');
    expect(transport.mock.calls[0][0]).toBe(current.grammarService.endpoint);
  });
});
