/**
 * Translation-related type definitions
 */

/**
 * Translation request
 */
export interface TranslationRequest {
  /** Text to translate */
  text: string;
  /** Source language code (ISO 639-1), 'auto' for auto-detect */
  sourceLanguage: string;
  /** Target language code (ISO 639-1) */
  targetLanguage: string;
}

/**
 * Translation result
 */
export interface TranslationResult {
  /** Translated text */
  translatedText: string;
  /** Detected source language (if auto-detect was used) */
  detectedSourceLanguage?: string;
  /** Confidence score of the translation (0-1) */
  confidence?: number;
}

/**
 * Batch translation request
 */
export interface BatchTranslationRequest {
  /** Array of texts to translate */
  texts: string[];
  /** Source language code (ISO 639-1), 'auto' for auto-detect */
  sourceLanguage: string;
  /** Target language code (ISO 639-1) */
  targetLanguage: string;
}

/**
 * Batch translation result
 */
export interface BatchTranslationResult {
  /** Array of translation results */
  results: TranslationResult[];
  /** Number of successful translations */
  successCount: number;
  /** Number of failed translations */
  failureCount: number;
}

/**
 * Translation service configuration
 */
export interface TranslationServiceConfig {
  /** API key for the service */
  apiKey: string;
  /** API endpoint URL (optional, uses default if not provided) */
  endpoint?: string;
  /** Request timeout in milliseconds */
  timeout?: number;
  /** Maximum retries on failure */
  maxRetries?: number;
  /** Rate limit: requests per second */
  rateLimit?: number;
}

/**
 * Translation error
 */
export class TranslationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode?: number,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'TranslationError';
  }
}

