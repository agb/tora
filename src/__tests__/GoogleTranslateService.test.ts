/**
 * Unit tests for GoogleTranslateService
 */

import { GoogleTranslateService } from '../services/GoogleTranslateService';
import { TranslationServiceFactory } from '../services/TranslationServiceFactory';
import { TranslationError } from '../core/types/TranslationTypes';

// Mock ApiClient
jest.mock('../utils/ApiClient', () => {
  return {
    ApiClient: jest.fn().mockImplementation(() => ({
      post: jest.fn()
    })),
    ApiError: class ApiError extends Error {
      constructor(
        message: string,
        public statusCode: number,
        public response?: unknown,
        public originalError?: Error
      ) {
        super(message);
        this.name = 'ApiError';
      }
    }
  };
});

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn()
  }
}));

describe('GoogleTranslateService', () => {
  const mockConfig = {
    apiKey: 'test-api-key',
    endpoint: 'https://translation.googleapis.com/language/translate/v2',
    timeout: 30000,
    maxRetries: 3,
    rateLimit: 100
  };

  describe('Initialization', () => {
    it('should create service with valid config', () => {
      const service = new GoogleTranslateService(mockConfig);
      
      expect(service).toBeDefined();
      expect(service.getName()).toBe('google');
      expect(service.isAvailable()).toBe(true);
    });

    it('should throw error if API key is missing', () => {
      expect(() => {
        new GoogleTranslateService({ apiKey: '' });
      }).toThrow(TranslationError);
    });

    it('should use default endpoint if not provided', () => {
      const service = new GoogleTranslateService({ apiKey: 'test-key' });
      expect(service.isAvailable()).toBe(true);
    });
  });

  describe('Service Availability', () => {
    it('should return true when API key is set', () => {
      const service = new GoogleTranslateService(mockConfig);
      expect(service.isAvailable()).toBe(true);
    });

    it('should throw error when API key is empty', () => {
      expect(() => {
        new GoogleTranslateService({ apiKey: '' });
      }).toThrow(TranslationError);
    });
  });

  describe('Translation', () => {
    let service: GoogleTranslateService;
    let mockApiClient: { post: jest.Mock };

    beforeEach(() => {
      const { ApiClient } = require('../utils/ApiClient');
      mockApiClient = new ApiClient() as { post: jest.Mock };
      service = new GoogleTranslateService(mockConfig);
      
      // Replace the internal apiClient with our mock
      (service as unknown as { apiClient: { post: jest.Mock } }).apiClient = mockApiClient;
    });

    it('should throw error if service is not available', async () => {
      // Create a service and then simulate it being unavailable
      const service = new GoogleTranslateService(mockConfig);
      // Manually set apiKey to empty to simulate unavailability
      (service as unknown as { apiKey: string }).apiKey = '';
      
      await expect(
        service.translate({
          text: 'Hello',
          sourceLanguage: 'en',
          targetLanguage: 'tr'
        })
      ).rejects.toThrow(TranslationError);
    });

    it('should translate text successfully', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          data: {
            translations: [{
              translatedText: 'Merhaba',
              detectedSourceLanguage: 'en'
            }]
          }
        },
        status: 200,
        headers: {}
      });

      const result = await service.translate({
        text: 'Hello',
        sourceLanguage: 'en',
        targetLanguage: 'tr'
      });

      expect(result.translatedText).toBe('Merhaba');
      expect(result.detectedSourceLanguage).toBe('en');
      expect(result.confidence).toBeGreaterThan(0);
    });

    it('should handle auto-detect source language', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          data: {
            translations: [{
              translatedText: 'Merhaba',
              detectedSourceLanguage: 'en'
            }]
          }
        },
        status: 200,
        headers: {}
      });

      const result = await service.translate({
        text: 'Hello',
        sourceLanguage: 'auto',
        targetLanguage: 'tr'
      });

      expect(result.detectedSourceLanguage).toBe('en');
    });

    it('should handle API errors', async () => {
      const { ApiError } = require('../utils/ApiClient');
      mockApiClient.post.mockRejectedValue(
        new ApiError('Rate limit exceeded', 429)
      );

      await expect(
        service.translate({
          text: 'Hello',
          sourceLanguage: 'en',
          targetLanguage: 'tr'
        })
      ).rejects.toThrow(TranslationError);
    });

    it('should handle network errors', async () => {
      mockApiClient.post.mockRejectedValue(new Error('Network error'));

      await expect(
        service.translate({
          text: 'Hello',
          sourceLanguage: 'en',
          targetLanguage: 'tr'
        })
      ).rejects.toThrow(TranslationError);
    });
  });

  describe('Batch Translation', () => {
    let service: GoogleTranslateService;
    let mockApiClient: { post: jest.Mock };

    beforeEach(() => {
      const { ApiClient } = require('../utils/ApiClient');
      mockApiClient = new ApiClient() as { post: jest.Mock };
      service = new GoogleTranslateService(mockConfig);
      (service as unknown as { apiClient: { post: jest.Mock } }).apiClient = mockApiClient;
    });

    it('should translate multiple texts', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          data: {
            translations: [
              { translatedText: 'Merhaba', detectedSourceLanguage: 'en' },
              { translatedText: 'Dünya', detectedSourceLanguage: 'en' }
            ]
          }
        },
        status: 200,
        headers: {}
      });

      const result = await service.translateBatch({
        texts: ['Hello', 'World'],
        sourceLanguage: 'en',
        targetLanguage: 'tr'
      });

      expect(result.results.length).toBe(2);
      expect(result.successCount).toBe(2);
      expect(result.failureCount).toBe(0);
      expect(result.results[0].translatedText).toBe('Merhaba');
    });

    it('should handle batch failures', async () => {
      mockApiClient.post.mockRejectedValue(new Error('API error'));

      const result = await service.translateBatch({
        texts: ['Hello', 'World'],
        sourceLanguage: 'en',
        targetLanguage: 'tr'
      });

      expect(result.results.length).toBe(2);
      expect(result.successCount).toBe(0);
      expect(result.failureCount).toBe(2);
    });
  });
});

describe('TranslationServiceFactory', () => {
  describe('Service Creation', () => {
    it('should create Google Translate service', () => {
      const service = TranslationServiceFactory.create('google', {
        apiKey: 'test-key'
      });

      expect(service).toBeDefined();
      expect(service.getName()).toBe('google');
    });

    it('should throw error for unsupported provider', () => {
      expect(() => {
        TranslationServiceFactory.create('deepl', {
          apiKey: 'test-key'
        });
      }).toThrow(TranslationError);
    });

    it('should throw error for unknown provider', () => {
      expect(() => {
        TranslationServiceFactory.create('unknown' as never, {
          apiKey: 'test-key'
        });
      }).toThrow(TranslationError);
    });
  });

  describe('Provider Information', () => {
    it('should return available providers', () => {
      const providers = TranslationServiceFactory.getAvailableProviders();
      
      expect(providers).toContain('google');
      expect(providers.length).toBeGreaterThan(0);
    });

    it('should check if provider is available', () => {
      expect(TranslationServiceFactory.isProviderAvailable('google')).toBe(true);
      expect(TranslationServiceFactory.isProviderAvailable('deepl')).toBe(false);
    });
  });
});
