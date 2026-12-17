import { ITranslationService } from './TranslationService';
import { GoogleTranslateService } from './GoogleTranslateService';
import { ModelTranslationService } from './ModelTranslationService';
import { Provider, PROVIDERS } from '../core/ProviderKeys';
import { TranslationServiceConfig, TranslationError } from '../core/types/TranslationTypes';
import { logger } from '../utils/logger';

/**
 * Supported translation service providers
 */
export type TranslationServiceProvider = Provider | 'deepl' | 'microsoft';

export class TranslationServiceFactory {
  /**
   * Create a translation service instance
   */
  public static create(
    provider: TranslationServiceProvider,
    config: TranslationServiceConfig
  ): ITranslationService {
    logger.info('Creating translation service', { provider });

    switch (provider) {
      case 'google':
        return new GoogleTranslateService(config);
      
      case 'chatgpt':
      case 'deepseek':
      case 'anthropic':
      case 'gemini':
        return new ModelTranslationService(provider, config);

      case 'deepl':
        // TODO: Implement DeepL service
        throw new TranslationError(
          'DeepL translation service is not yet implemented',
          'SERVICE_NOT_IMPLEMENTED'
        );
      
      case 'microsoft':
        // TODO: Implement Microsoft Translator service
        throw new TranslationError(
          'Microsoft Translator service is not yet implemented',
          'SERVICE_NOT_IMPLEMENTED'
        );
      
      default:
        throw new TranslationError(
          `Unknown translation service provider: ${provider}`,
          'UNKNOWN_PROVIDER'
        );
    }
  }

  /**
   * Get list of available translation service providers
   */
  public static getAvailableProviders(): TranslationServiceProvider[] {
    return Object.keys(PROVIDERS) as Provider[];
  }

  /**
   * Check if a provider is available
   */
  public static isProviderAvailable(provider: TranslationServiceProvider): boolean {
    return this.getAvailableProviders().includes(provider);
  }
}
