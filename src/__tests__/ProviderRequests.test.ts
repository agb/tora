import { Provider } from '../core/ProviderKeys';
import { TranslationServiceFactory } from '../services/TranslationServiceFactory';

describe('provider transport', () => {
  const request = { sourceLanguage: 'en', targetLanguage: 'tr', text: 'Fixture input' };
  const key = 'test-credential';
  const cases: Array<[Provider, string, string, object]> = [
    ['chatgpt', 'api.openai.com', 'Authorization', { choices: [{ message: { content: 'Output' } }] }],
    ['deepseek', 'api.deepseek.com', 'Authorization', { choices: [{ message: { content: 'Output' } }] }],
    ['anthropic', 'api.anthropic.com', 'x-api-key', {
      content: [{ type: 'thinking', text: 'ignore' }, { type: 'text', text: 'Output' }],
    }],
    ['gemini', 'generativelanguage.googleapis.com', 'x-goog-api-key', {
      candidates: [{ content: { parts: [{ thought: true, text: 'ignore' }, { text: 'Output' }] } }],
    }],
    ['google', 'translation.googleapis.com', 'x-goog-api-key', {
      data: { translations: [{ translatedText: 'Output' }] },
    }],
  ];

  afterEach(() => jest.restoreAllMocks());

  it.each(cases)('sends only the %s credential in a header to the correct HTTPS origin',
    async (provider, host, header, response) => {
      const transport = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json(response));
      const service = TranslationServiceFactory.create(provider, { apiKey: key });
      const result = await service.translate(request);
      expect(result.translatedText).toBe('Output');
      expect(transport).toHaveBeenCalledTimes(1);
      const [url, options] = transport.mock.calls[0];
      expect(new URL(String(url)).origin).toBe('https://' + host);
      expect(String(url).includes(key)).toBe(false);
      expect(options?.redirect).toBe('error');
      expect(new Headers(options?.headers).get(header) ===
        (header === 'Authorization' ? 'Bearer ' + key : key)).toBe(true);
      expect(String(options?.body).includes(key)).toBe(false);
      expect(String(options?.body).includes(request.text)).toBe(true);
    });

  it('discards server-supplied error details before constructing provider errors', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ key, ...request }, {
      status: 401, statusText: key,
    }));
    const service = TranslationServiceFactory.create('anthropic', { apiKey: key });
    await expect(service.translate(request)).rejects.toMatchObject({
      code: 'AUTHENTICATION_ERROR',
      message: 'Invalid Anthropic API key or permissions',
      originalError: undefined,
    });
  });
});
