/**
 * Google Translate Service Implementation
 */

import { ITranslationService } from './TranslationService';
import {
  TranslationRequest,
  TranslationResult,
  BatchTranslationRequest,
  BatchTranslationResult,
  TranslationServiceConfig,
  TranslationError
} from '../core/types/TranslationTypes';
import { ApiClient, ApiError } from '../utils/ApiClient';
import { logger } from '../utils/logger';

/**
 * Google Translate API response structure
 */
interface GoogleTranslateResponse {
  data: {
    translations: Array<{
      translatedText: string;
      detectedSourceLanguage?: string;
    }>;
  };
}

/**
 * Google Translate Service
 */
export class GoogleTranslateService implements ITranslationService {
  private apiKey: string;
  private endpoint: string;
  private apiClient: ApiClient;
  private rateLimiter: RateLimiter;
  private readonly serviceName = 'google';

  constructor(config: TranslationServiceConfig) {
    if (!config.apiKey) {
      throw new TranslationError('API key is required for Google Translate service', 'MISSING_API_KEY');
    }

    this.apiKey = config.apiKey;
    this.endpoint = config.endpoint || 'https://translation.googleapis.com/language/translate/v2';
    this.apiClient = new ApiClient(
      config.timeout || 30000,
      config.maxRetries || 3,
      1000
    );

    // Initialize rate limiter (default: 100 requests per minute)
    const requestsPerMinute = config.rateLimit ? config.rateLimit * 60 : 100;
    this.rateLimiter = new RateLimiter(requestsPerMinute);
  }

  /**
   * Get service name
   */
  public getName(): string {
    return this.serviceName;
  }

  /**
   * Check if service is available
   */
  public isAvailable(): boolean {
    return !!this.apiKey;
  }

  /**
   * Translate a single text
   */
  public async translate(request: TranslationRequest): Promise<TranslationResult> {
    if (!this.isAvailable()) {
      throw new TranslationError('Google Translate service is not configured', 'SERVICE_UNAVAILABLE');
    }

    // Wait for rate limit
    await this.rateLimiter.wait();

    try {
      const url = this.endpoint;
      
      const requestBody = {
        q: request.text,
        source: request.sourceLanguage === 'auto' ? undefined : request.sourceLanguage,
        target: request.targetLanguage,
        format: 'text'
      };

      logger.debug('Translating text with Google Translate', {
        sourceLanguage: request.sourceLanguage,
        targetLanguage: request.targetLanguage,
        textLength: request.text.length
      });

      const response = await this.apiClient.post<GoogleTranslateResponse>(url, requestBody, {
        headers: {
          'x-goog-api-key': this.apiKey,
          'Content-Type': 'application/json'
        }
      });

      const translation = response.data.data.translations[0];
      
      if (!translation) {
        throw new TranslationError('No translation returned from API', 'NO_TRANSLATION');
      }

      return {
        translatedText: translation.translatedText,
        detectedSourceLanguage: translation.detectedSourceLanguage,
        confidence: 0.95 // Google Translate typically has high confidence
      };
    } catch (error) {
      if (error instanceof ApiError) {
        // Handle specific API errors
        if (error.statusCode === 429) {
          throw new TranslationError(
            'Rate limit exceeded. Please try again later.',
            'RATE_LIMIT_EXCEEDED',
            error.statusCode,
            error
          );
        } else if (error.statusCode === 403) {
          throw new TranslationError(
            'Invalid API key or insufficient permissions',
            'AUTHENTICATION_ERROR',
            error.statusCode,
            error
          );
        } else if (error.statusCode === 400) {
          throw new TranslationError(
            'Invalid translation request',
            'INVALID_REQUEST',
            error.statusCode,
            error
          );
        }
      }

      // Re-throw TranslationError as-is
      if (error instanceof TranslationError) {
        throw error;
      }

      // Wrap other errors
      throw new TranslationError(
        `Translation failed: ${error instanceof Error ? error.message : String(error)}`,
        'TRANSLATION_ERROR',
        undefined,
        error instanceof Error ? error : new Error(String(error))
      );
    }
  }

  /**
   * Translate multiple texts in batch
   */
  public async translateBatch(request: BatchTranslationRequest): Promise<BatchTranslationResult> {
    if (!this.isAvailable()) {
      throw new TranslationError('Google Translate service is not configured', 'SERVICE_UNAVAILABLE');
    }

    const results: TranslationResult[] = [];
    let successCount = 0;
    let failureCount = 0;

    // Google Translate API supports batch translation in a single request
    // But we'll process in chunks to respect rate limits
    const chunkSize = 100; // Google allows up to 100 texts per request
    const chunks: string[][] = [];

    for (let i = 0; i < request.texts.length; i += chunkSize) {
      chunks.push(request.texts.slice(i, i + chunkSize));
    }

    for (const chunk of chunks) {
      // Wait for rate limit
      await this.rateLimiter.wait();

      try {
        const url = this.endpoint;
        
        const requestBody = {
          q: chunk,
          source: request.sourceLanguage === 'auto' ? undefined : request.sourceLanguage,
          target: request.targetLanguage,
          format: 'text'
        };

        logger.debug('Translating batch with Google Translate', {
          sourceLanguage: request.sourceLanguage,
          targetLanguage: request.targetLanguage,
          chunkSize: chunk.length
        });

        const response = await this.apiClient.post<GoogleTranslateResponse>(url, requestBody, {
          headers: {
            'x-goog-api-key': this.apiKey,
            'Content-Type': 'application/json'
          }
        });

        const translations = response.data.data.translations;
        
        for (const translation of translations) {
          results.push({
            translatedText: translation.translatedText,
            detectedSourceLanguage: translation.detectedSourceLanguage,
            confidence: 0.95
          });
          successCount++;
        }
      } catch (error) {
        // If batch fails, mark all items in chunk as failed
        for (let i = 0; i < chunk.length; i++) {
          results.push({
            translatedText: '',
            confidence: 0
          });
          failureCount++;
        }

        logger.error('Batch translation chunk failed', { error, chunkSize: chunk.length });
      }
    }

    return {
      results,
      successCount,
      failureCount
    };
  }
}

/**
 * Simple rate limiter
 */
class RateLimiter {
  private requests: number[] = [];
  private readonly maxRequests: number;
  private readonly timeWindow: number; // in milliseconds

  constructor(maxRequestsPerMinute: number) {
    this.maxRequests = maxRequestsPerMinute;
    this.timeWindow = 60000; // 1 minute
  }

  /**
   * Wait if necessary to respect rate limit
   */
  public async wait(): Promise<void> {
    const now = Date.now();
    
    // Remove requests outside the time window
    this.requests = this.requests.filter(timestamp => now - timestamp < this.timeWindow);

    if (this.requests.length >= this.maxRequests) {
      // Calculate wait time until the oldest request expires
      const oldestRequest = this.requests[0];
      const waitTime = this.timeWindow - (now - oldestRequest) + 100; // Add 100ms buffer
      
      if (waitTime > 0) {
        logger.debug('Rate limit reached, waiting', { waitTime });
        await this.sleep(waitTime);
        
        // Clean up again after waiting
        const newNow = Date.now();
        this.requests = this.requests.filter(timestamp => newNow - timestamp < this.timeWindow);
      }
    }

    // Record this request
    this.requests.push(Date.now());
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

