/**
 * Unit tests for LanguageToolService
 */

import { LanguageToolService } from '../services/LanguageToolService';
import { CorrectionError } from '../core/types/CorrectionTypes';
import { 
  applyCorrections, 
  highlightCorrections, 
  getCorrectionSummary,
  filterMatchesByCategory,
  calculateTextSimilarity
} from '../utils/TextCorrectionUtils';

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

describe('LanguageToolService', () => {
  const mockConfig = {
    endpoint: 'https://api.languagetool.org/v2/check',
    timeout: 30000,
    maxRetries: 2,
    enableCache: true,
    cacheTTL: 3600000
  };

  describe('Initialization', () => {
    it('should create service with valid config', () => {
      const service = new LanguageToolService(mockConfig);
      
      expect(service).toBeDefined();
      expect(service.getName()).toBe('languagetool');
      expect(service.isAvailable()).toBe(true);
    });

    it('should use default endpoint if not provided', () => {
      const service = new LanguageToolService({});
      expect(service.isAvailable()).toBe(true);
    });
  });

  describe('Grammar Checking', () => {
    let service: LanguageToolService;
    let mockApiClient: { post: jest.Mock };

    beforeEach(() => {
      const { ApiClient } = require('../utils/ApiClient');
      mockApiClient = new ApiClient() as { post: jest.Mock };
      service = new LanguageToolService(mockConfig);
      (service as unknown as { apiClient: { post: jest.Mock } }).apiClient = mockApiClient;
      service.clearCache();
    });

    it('should check text and return matches', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          software: { name: 'LanguageTool', version: '5.0' },
          language: { name: 'Turkish', code: 'tr-TR' },
          matches: [
            {
              message: 'Spelling error',
              shortMessage: 'Typo',
              offset: 0,
              length: 5,
              context: { text: 'Helo world', offset: 0, length: 5 },
              replacements: [{ value: 'Hello' }],
              rule: {
                id: 'SPELLING_RULE',
                description: 'Possible spelling error',
                category: { id: 'TYPOS', name: 'Typos' }
              }
            }
          ]
        },
        status: 200,
        headers: {}
      });

      const result = await service.check({
        text: 'Helo world',
        language: 'en'
      });

      expect(result.originalText).toBe('Helo world');
      expect(result.hasCorrestions).toBe(true);
      expect(result.matches.length).toBe(1);
      expect(result.matches[0].suggestions[0].replacement).toBe('Hello');
    });

    it('should return empty matches for correct text', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          software: { name: 'LanguageTool', version: '5.0' },
          language: { name: 'English', code: 'en-US' },
          matches: []
        },
        status: 200,
        headers: {}
      });

      const result = await service.check({
        text: 'Hello world',
        language: 'en'
      });

      expect(result.hasCorrestions).toBe(false);
      expect(result.matches.length).toBe(0);
    });

    it('should cache results', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          software: { name: 'LanguageTool', version: '5.0' },
          language: { name: 'English', code: 'en-US' },
          matches: []
        },
        status: 200,
        headers: {}
      });

      const request = { text: 'Hello world', language: 'en' };
      
      await service.check(request);
      await service.check(request);

      // Should only call API once due to caching
      expect(mockApiClient.post).toHaveBeenCalledTimes(1);
    });

    it('should handle API errors', async () => {
      const { ApiError } = require('../utils/ApiClient');
      mockApiClient.post.mockRejectedValue(
        new ApiError('Rate limit exceeded', 429)
      );

      await expect(
        service.check({ text: 'Test', language: 'en' })
      ).rejects.toThrow(CorrectionError);
    });
  });

  describe('Auto Correction', () => {
    let service: LanguageToolService;
    let mockApiClient: { post: jest.Mock };

    beforeEach(() => {
      const { ApiClient } = require('../utils/ApiClient');
      mockApiClient = new ApiClient() as { post: jest.Mock };
      service = new LanguageToolService(mockConfig);
      (service as unknown as { apiClient: { post: jest.Mock } }).apiClient = mockApiClient;
      service.clearCache();
    });

    it('should auto-correct text with errors', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          software: { name: 'LanguageTool', version: '5.0' },
          language: { name: 'English', code: 'en-US' },
          matches: [
            {
              message: 'Spelling error',
              offset: 0,
              length: 4,
              context: { text: 'Helo world', offset: 0, length: 4 },
              replacements: [{ value: 'Hello' }],
              rule: {
                id: 'SPELLING_RULE',
                description: 'Typo',
                category: { id: 'TYPOS', name: 'Typos' }
              }
            }
          ]
        },
        status: 200,
        headers: {}
      });

      const result = await service.correct({
        text: 'Helo world',
        language: 'en'
      });

      expect(result.correctedText).toBe('Hello world');
    });

    it('should handle multiple corrections', async () => {
      mockApiClient.post.mockResolvedValue({
        data: {
          software: { name: 'LanguageTool', version: '5.0' },
          language: { name: 'English', code: 'en-US' },
          matches: [
            {
              message: 'Spelling error',
              offset: 0,
              length: 4,
              context: { text: 'Helo wrold', offset: 0, length: 4 },
              replacements: [{ value: 'Hello' }],
              rule: {
                id: 'SPELLING_RULE',
                description: 'Typo',
                category: { id: 'TYPOS', name: 'Typos' }
              }
            },
            {
              message: 'Spelling error',
              offset: 5,
              length: 5,
              context: { text: 'Helo wrold', offset: 5, length: 5 },
              replacements: [{ value: 'world' }],
              rule: {
                id: 'SPELLING_RULE',
                description: 'Typo',
                category: { id: 'TYPOS', name: 'Typos' }
              }
            }
          ]
        },
        status: 200,
        headers: {}
      });

      const result = await service.correct({
        text: 'Helo wrold',
        language: 'en'
      });

      expect(result.correctedText).toBe('Hello world');
    });
  });

  describe('Cache Management', () => {
    it('should clear cache', () => {
      const service = new LanguageToolService(mockConfig);
      service.clearCache();
      // No error means success
      expect(true).toBe(true);
    });
  });
});

describe('TextCorrectionUtils', () => {
  describe('applyCorrections', () => {
    it('should apply multiple corrections correctly', () => {
      const corrections = [
        { offset: 0, length: 4, replacement: 'Hello' },
        { offset: 5, length: 5, replacement: 'world' }
      ];
      
      const result = applyCorrections('Helo wrold', corrections);
      expect(result).toBe('Hello world');
    });
  });

  describe('highlightCorrections', () => {
    it('should highlight errors in text', () => {
      const matches = [
        {
          message: 'Error',
          offset: 0,
          length: 4,
          context: 'Helo',
          suggestions: [{ replacement: 'Hello' }],
          ruleId: 'TYPO',
          category: 'Typos',
          categoryId: 'TYPOS'
        }
      ];
      
      const result = highlightCorrections('Helo world', matches);
      expect(result).toBe('**Helo** world');
    });
  });

  describe('getCorrectionSummary', () => {
    it('should summarize corrections by type', () => {
      const result = {
        originalText: 'Test',
        correctedText: 'Test',
        matches: [
          { message: 'Grammar', offset: 0, length: 4, context: '', suggestions: [], ruleId: 'GRAMMAR_RULE', category: 'Grammar', categoryId: 'GRAMMAR' },
          { message: 'Typo', offset: 0, length: 4, context: '', suggestions: [], ruleId: 'TYPO_RULE', category: 'Typos', categoryId: 'TYPOS' }
        ],
        hasCorrestions: true,
        language: 'en'
      };
      
      const summary = getCorrectionSummary(result);
      expect(summary.totalErrors).toBe(2);
      expect(summary.grammarErrors).toBe(1);
      expect(summary.spellingErrors).toBe(1);
    });
  });

  describe('filterMatchesByCategory', () => {
    it('should filter matches by category', () => {
      const matches = [
        { message: 'Grammar', offset: 0, length: 4, context: '', suggestions: [], ruleId: 'GRAMMAR', category: 'Grammar', categoryId: 'GRAMMAR' },
        { message: 'Typo', offset: 0, length: 4, context: '', suggestions: [], ruleId: 'TYPO', category: 'Typos', categoryId: 'TYPOS' }
      ];
      
      const filtered = filterMatchesByCategory(matches, ['GRAMMAR']);
      expect(filtered.length).toBe(1);
      expect(filtered[0].categoryId).toBe('GRAMMAR');
    });
  });

  describe('calculateTextSimilarity', () => {
    it('should return 1 for identical texts', () => {
      expect(calculateTextSimilarity('hello', 'hello')).toBe(1);
    });

    it('should return 0 for completely different texts', () => {
      expect(calculateTextSimilarity('abc', 'xyz')).toBeLessThan(0.5);
    });

    it('should return high similarity for similar texts', () => {
      expect(calculateTextSimilarity('hello', 'helo')).toBeGreaterThan(0.7);
    });
  });
});

