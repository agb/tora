import { PROVIDERS, type Provider } from '../core/ProviderKeys';
import { TranslationServiceFactory } from '../services/TranslationServiceFactory';

describe('TranslationServiceFactory', () => {
  it.each(Object.keys(PROVIDERS) as Provider[])(
    'keeps using the selected %s provider without a local quota or fallback',
    provider => {
      expect(TranslationServiceFactory.isProviderAvailable(provider)).toBe(true);
      for (let request = 0; request < 12; request++) {
        const service = TranslationServiceFactory.create(provider, { apiKey: 'test-key' });
        expect(service.getName()).toBe(provider);
      }
    },
  );
});
