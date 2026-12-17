/**
 * LanguageTool Grammar Correction Service Implementation
 */

import { ICorrectionService } from './CorrectionService';
import {
  CorrectionRequest,
  CorrectionResult,
  CorrectionMatch,
  CorrectionServiceConfig,
  CorrectionError
} from '../core/types/CorrectionTypes';
import { ApiClient, ApiError } from '../utils/ApiClient';
import { logger } from '../utils/logger';

/**
 * LanguageTool API response structure
 */
interface LanguageToolResponse {
  software: {
    name: string;
    version: string;
  };
  language: {
    name: string;
    code: string;
    detectedLanguage?: {
      name: string;
      code: string;
      confidence: number;
    };
  };
  matches: Array<{
    message: string;
    shortMessage?: string;
    offset: number;
    length: number;
    context: {
      text: string;
      offset: number;
      length: number;
    };
    replacements: Array<{
      value: string;
    }>;
    rule: {
      id: string;
      description: string;
      category: {
        id: string;
        name: string;
      };
    };
  }>;
}

/**
 * Cache entry for correction results
 */
interface CacheEntry {
  result: CorrectionResult;
  timestamp: number;
}

/**
 * LanguageTool Grammar Correction Service
 */
export class LanguageToolService implements ICorrectionService {
  private endpoint: string;
  private apiKey?: string;
  private apiClient: ApiClient;
  private cache: Map<string, CacheEntry>;
  private cacheTTL: number;
  private enableCache: boolean;
  private readonly serviceName = 'languagetool';

  constructor(config: CorrectionServiceConfig) {
    this.endpoint = config.endpoint || 'https://api.languagetool.org/v2/check';
    this.apiKey = config.apiKey;
    this.apiClient = new ApiClient(
      config.timeout || 30000,
      config.maxRetries || 2,
      1000
    );
    this.cache = new Map();
    this.cacheTTL = config.cacheTTL || 3600000; // 1 hour default
    this.enableCache = config.enableCache !== false;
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
    return !!this.endpoint;
  }

  /**
   * Generate cache key
   */
  private getCacheKey(request: CorrectionRequest): string {
    return `${request.language}:${request.text}:${request.enabledCategories?.join(',') || ''}:${request.disabledCategories?.join(',') || ''}`;
  }

  /**
   * Get cached result if available and not expired
   */
  private getCachedResult(key: string): CorrectionResult | null {
    if (!this.enableCache) {
      return null;
    }

    const entry = this.cache.get(key);
    if (!entry) {
      return null;
    }

    const age = Date.now() - entry.timestamp;
    if (age > this.cacheTTL) {
      this.cache.delete(key);
      return null;
    }

    return entry.result;
  }

  /**
   * Cache a correction result
   */
  private cacheResult(key: string, result: CorrectionResult): void {
    if (!this.enableCache) {
      return;
    }

    // Limit cache size
    const maxCacheSize = 500;
    if (this.cache.size >= maxCacheSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(key, {
      result,
      timestamp: Date.now()
    });
  }

  /**
   * Clear the correction cache
   */
  public clearCache(): void {
    this.cache.clear();
    logger.debug('LanguageTool cache cleared');
  }

  /**
   * Check text for grammar and spelling errors
   */
  public async check(request: CorrectionRequest): Promise<CorrectionResult> {
    if (!this.isAvailable()) {
      throw new CorrectionError('LanguageTool service is not configured', 'SERVICE_UNAVAILABLE');
    }

    // Check cache
    const cacheKey = this.getCacheKey(request);
    const cached = this.getCachedResult(cacheKey);
    if (cached) {
      logger.debug('Using cached correction result');
      return cached;
    }

    try {
      // Build form data for LanguageTool API
      const formData = new URLSearchParams();
      formData.append('text', request.text);
      formData.append('language', this.mapLanguageCode(request.language));
      
      if (request.enabledCategories && request.enabledCategories.length > 0) {
        formData.append('enabledCategories', request.enabledCategories.join(','));
      }
      
      if (request.disabledCategories && request.disabledCategories.length > 0) {
        formData.append('disabledCategories', request.disabledCategories.join(','));
      }
      
      if (request.disabledRules && request.disabledRules.length > 0) {
        formData.append('disabledRules', request.disabledRules.join(','));
      }

      logger.debug('Checking text with LanguageTool', {
        language: request.language,
        textLength: request.text.length
      });

      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      };

      if (this.apiKey) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const response = await this.apiClient.post<LanguageToolResponse>(
        this.endpoint,
        formData.toString(),
        { headers }
      );

      const result = this.parseResponse(request.text, response.data);

      // Cache the result
      this.cacheResult(cacheKey, result);

      return result;
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.statusCode === 429) {
          throw new CorrectionError(
            'LanguageTool rate limit exceeded. Please try again later.',
            'RATE_LIMIT_EXCEEDED',
            error.statusCode,
            error
          );
        } else if (error.statusCode === 400) {
          throw new CorrectionError(
            'Invalid correction request',
            'INVALID_REQUEST',
            error.statusCode,
            error
          );
        }
      }

      if (error instanceof CorrectionError) {
        throw error;
      }

      throw new CorrectionError(
        `Grammar check failed: ${error instanceof Error ? error.message : String(error)}`,
        'CORRECTION_ERROR',
        undefined,
        error instanceof Error ? error : new Error(String(error))
      );
    }
  }

  /**
   * Check text and auto-apply corrections
   */
  public async correct(request: CorrectionRequest): Promise<CorrectionResult> {
    const checkResult = await this.check(request);

    if (!checkResult.hasCorrestions || checkResult.matches.length === 0) {
      return checkResult;
    }

    // Apply corrections in reverse order to maintain correct offsets
    let correctedText = checkResult.originalText;
    const sortedMatches = [...checkResult.matches].sort((a, b) => b.offset - a.offset);

    for (const match of sortedMatches) {
      if (match.suggestions.length > 0) {
        const replacement = match.suggestions[0].replacement;
        correctedText = 
          correctedText.substring(0, match.offset) +
          replacement +
          correctedText.substring(match.offset + match.length);
      }
    }

    return {
      ...checkResult,
      correctedText
    };
  }

  /**
   * Parse LanguageTool API response
   */
  private parseResponse(originalText: string, response: LanguageToolResponse): CorrectionResult {
    const matches: CorrectionMatch[] = response.matches.map(match => ({
      message: match.message,
      shortMessage: match.shortMessage,
      offset: match.offset,
      length: match.length,
      context: match.context.text,
      suggestions: match.replacements.map(r => ({
        replacement: r.value,
        confidence: 0.9
      })),
      ruleId: match.rule.id,
      category: match.rule.category.name,
      categoryId: match.rule.category.id
    }));

    return {
      originalText,
      correctedText: originalText, // Will be updated by correct() if needed
      matches,
      hasCorrestions: matches.length > 0,
      language: response.language.detectedLanguage?.code || response.language.code
    };
  }

  /**
   * Map ISO 639-1 language code to LanguageTool format
   */
  private mapLanguageCode(code: string): string {
    const mappings: Record<string, string> = {
      'tr': 'tr-TR',
      'en': 'en-US',
      'de': 'de-DE',
      'fr': 'fr-FR',
      'es': 'es-ES',
      'it': 'it-IT',
      'pt': 'pt-PT',
      'ru': 'ru-RU',
      'nl': 'nl-NL',
      'pl': 'pl-PL'
    };

    return mappings[code.toLowerCase()] || code;
  }
}

