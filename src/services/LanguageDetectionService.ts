/**
 * Language Detection Service
 * Service wrapper for language detection functionality
 */

import { LanguageDetector } from '../core/LanguageDetector';
import { LanguageDetectionResult, LanguageDetectionOptions } from '../core/types/LanguageTypes';
import { logger } from '../utils/logger';

/**
 * Language Detection Service
 * Provides a singleton service interface for language detection
 */
export class LanguageDetectionService {
  private static instance: LanguageDetectionService | null = null;
  private detector: LanguageDetector;

  private constructor() {
    this.detector = new LanguageDetector();
    // Initialize detector asynchronously (loads franc module)
    this.detector.initialize().catch((error) => {
      logger.warn('Failed to initialize language detector', { error });
    });
    logger.info('LanguageDetectionService initialized');
  }

  /**
   * Get singleton instance
   */
  public static getInstance(): LanguageDetectionService {
    if (!LanguageDetectionService.instance) {
      LanguageDetectionService.instance = new LanguageDetectionService();
    }
    return LanguageDetectionService.instance;
  }

  /**
   * Detect language of text
   */
  public detect(text: string, options?: LanguageDetectionOptions): LanguageDetectionResult {
    return this.detector.detect(text, options);
  }

  /**
   * Clear detection cache
   */
  public clearCache(): void {
    this.detector.clearCache();
  }

  /**
   * Get cache statistics
   */
  public getCacheStats(): { size: number; maxAge: number } {
    return this.detector.getCacheStats();
  }

  /**
   * Configure detector settings
   */
  public configure(confidenceThreshold?: number, minTextLength?: number): void {
    if (confidenceThreshold !== undefined) {
      this.detector.setConfidenceThreshold(confidenceThreshold);
    }
    if (minTextLength !== undefined) {
      this.detector.setMinTextLength(minTextLength);
    }
  }
}

// Export singleton getter
export function getLanguageDetectionService(): LanguageDetectionService {
  return LanguageDetectionService.getInstance();
}

