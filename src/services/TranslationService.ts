/**
 * Abstract Translation Service Interface
 * Defines the contract for translation service implementations
 */

import { TranslationRequest, TranslationResult, BatchTranslationRequest, BatchTranslationResult } from '../core/types/TranslationTypes';

/**
 * Abstract translation service interface
 */
export interface ITranslationService {
  /**
   * Translate a single text
   */
  translate(request: TranslationRequest): Promise<TranslationResult>;

  /**
   * Translate multiple texts in batch
   */
  translateBatch(request: BatchTranslationRequest): Promise<BatchTranslationResult>;

  /**
   * Check if the service is available/configured
   */
  isAvailable(): boolean;

  /**
   * Get service name/identifier
   */
  getName(): string;
}

