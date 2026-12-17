/**
 * Unit tests for LanguageDetector
 */

// Mock franc module before importing LanguageDetector
jest.mock('franc', () => ({
  franc: jest.fn((text: string) => {
    // Simple mock implementation - franc returns ISO 639-3 codes
    const lowerText = text.toLowerCase();
    if (lowerText.includes('merhaba') || lowerText.includes('türkçe') || lowerText.includes('nasıl')) {
      return 'tur'; // ISO 639-3 for Turkish
    }
    if (lowerText.includes('hello') || lowerText.includes('english') || lowerText.includes('test') || lowerText.includes('this is')) {
      return 'eng'; // ISO 639-3 for English
    }
    if (text.length < 10) {
      return 'und'; // Undetermined
    }
    return 'eng'; // Default to English
  })
}));

import { LanguageDetector } from '../core/LanguageDetector';
import { LanguageDetectionService } from '../services/LanguageDetectionService';

describe('LanguageDetector', () => {
  let detector: LanguageDetector;

  beforeEach(() => {
    detector = new LanguageDetector(0.8, 10);
  });

  afterEach(() => {
    detector.clearCache();
  });

  describe('Basic Detection', () => {
    it('should detect Turkish text', () => {
      const text = 'Merhaba, nasılsınız? Bu bir Türkçe metin örneğidir. Bu metin Türkçe dilinde yazılmıştır ve dil algılama sistemi tarafından doğru şekilde tanınmalıdır.';
      const result = detector.detect(text, { confidenceThreshold: 0.5 });
      
      expect(result.language).toBe('tr');
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.reliable).toBe(true);
    });

    it('should detect English text', () => {
      const text = 'Hello, how are you? This is an example English text. This text is written in English and should be correctly identified by the language detection system.';
      const result = detector.detect(text, { confidenceThreshold: 0.5 });
      
      expect(result.language).toBe('en');
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.reliable).toBe(true);
    });

    it('should return confidence score', () => {
      const text = 'This is a longer English text that should have a reasonable confidence score for detection.';
      const result = detector.detect(text);
      
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    });
  });

  describe('Short Text Handling', () => {
    it('should return unknown for text shorter than minimum length', () => {
      const text = 'Hi';
      const result = detector.detect(text);
      
      expect(result.language).toBe('unknown');
      expect(result.reliable).toBe(false);
    });

    it('should allow custom minimum text length', () => {
      const text = 'Hello';
      const result = detector.detect(text, { minTextLength: 3 });
      
      // Should attempt detection for text longer than 3 characters
      expect(result.language).not.toBeUndefined();
    });

    it('should handle empty text', () => {
      const result = detector.detect('');
      
      expect(result.language).toBe('unknown');
      expect(result.reliable).toBe(false);
    });

    it('should handle null/undefined input', () => {
      const result1 = detector.detect(null as unknown as string);
      const result2 = detector.detect(undefined as unknown as string);
      
      expect(result1.language).toBe('unknown');
      expect(result2.language).toBe('unknown');
    });
  });

  describe('Confidence Threshold', () => {
    it('should mark result as reliable when confidence meets threshold', () => {
      const text = 'This is a longer English text that should have high confidence for detection.';
      const result = detector.detect(text, { confidenceThreshold: 0.5 });
      
      expect(result.reliable).toBe(true);
    });

    it('should mark result as unreliable when confidence below threshold', () => {
      const text = 'Hi there';
      const result = detector.detect(text, { confidenceThreshold: 0.95 });
      
      // Short text will likely have lower confidence
      expect(result.reliable).toBe(false);
    });

    it('should use default threshold when not specified', () => {
      const text = 'This is a test text in English language.';
      const result = detector.detect(text);
      
      // Should use default threshold of 0.8
      expect(result.reliable).toBeDefined();
    });
  });

  describe('Whitelist and Blacklist', () => {
    it('should filter out languages in blacklist', () => {
      const text = 'Hello, this is English text.';
      const result = detector.detect(text, { blacklist: ['en'] });
      
      expect(result.language).toBe('unknown');
    });

    it('should only allow languages in whitelist', () => {
      const text = 'Hello, this is English text.';
      const result = detector.detect(text, { whitelist: ['tr'] });
      
      // English should be filtered out, result should be unknown
      expect(result.language).toBe('unknown');
    });

    it('should allow language in whitelist', () => {
      const text = 'Hello, this is English text.';
      const result = detector.detect(text, { whitelist: ['en', 'tr'] });
      
      expect(result.language).toBe('en');
    });

    it('should handle both whitelist and blacklist', () => {
      const text = 'Hello, this is English text.';
      const result = detector.detect(text, { 
        whitelist: ['en', 'tr'],
        blacklist: ['en']
      });
      
      // English is in whitelist but also in blacklist, so should be filtered
      expect(result.language).toBe('unknown');
    });
  });

  describe('Caching', () => {
    it('should cache detection results', () => {
      const text = 'This is a test text for caching.';
      
      const result1 = detector.detect(text);
      const stats1 = detector.getCacheStats();
      
      const result2 = detector.detect(text);
      const stats2 = detector.getCacheStats();
      
      // Results should be identical
      expect(result1).toEqual(result2);
      // Cache size should remain the same (same text)
      expect(stats2.size).toBe(stats1.size);
    });

    it('should not cache when caching is disabled', () => {
      const text = 'This is a test text.';
      
      detector.detect(text, { useCache: false });
      const stats1 = detector.getCacheStats();
      
      detector.detect(text, { useCache: false });
      const stats2 = detector.getCacheStats();
      
      // Cache size should not increase
      expect(stats2.size).toBe(stats1.size);
    });

    it('should clear cache', () => {
      const text = 'Test text for cache clearing.';
      
      detector.detect(text);
      expect(detector.getCacheStats().size).toBeGreaterThan(0);
      
      detector.clearCache();
      expect(detector.getCacheStats().size).toBe(0);
    });

    it('should not cache unknown results', () => {
      const text = 'Hi'; // Too short
      
      detector.detect(text);
      const stats = detector.getCacheStats();
      
      // Unknown results should not be cached
      expect(stats.size).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle detection errors gracefully', () => {
      // Create a detector with invalid settings to potentially cause errors
      const detector = new LanguageDetector();
      
      // Even with edge cases, should return a result (possibly unknown)
      const result = detector.detect('Test');
      
      expect(result).toBeDefined();
      expect(result.language).toBeDefined();
    });
  });

  describe('Configuration', () => {
    it('should allow setting confidence threshold', () => {
      detector.setConfidenceThreshold(0.9);
      
      const text = 'This is a test text.';
      const result = detector.detect(text);
      
      // Should use new threshold
      expect(result.reliable).toBeDefined();
    });

    it('should reject invalid confidence threshold', () => {
      expect(() => {
        detector.setConfidenceThreshold(1.5);
      }).toThrow();
      
      expect(() => {
        detector.setConfidenceThreshold(-0.1);
      }).toThrow();
    });

    it('should allow setting minimum text length', () => {
      detector.setMinTextLength(5);
      
      const text = 'Test';
      const result = detector.detect(text);
      
      expect(result.language).toBe('unknown');
    });

    it('should reject invalid minimum text length', () => {
      expect(() => {
        detector.setMinTextLength(-1);
      }).toThrow();
    });
  });
});

describe('LanguageDetectionService', () => {
  describe('Singleton Pattern', () => {
    it('should return the same instance', () => {
      const service1 = LanguageDetectionService.getInstance();
      const service2 = LanguageDetectionService.getInstance();
      
      expect(service1).toBe(service2);
    });
  });

  describe('Detection', () => {
    it('should detect language through service', () => {
      const service = LanguageDetectionService.getInstance();
      const text = 'This is an English text example.';
      
      const result = service.detect(text);
      
      expect(result.language).toBe('en');
      expect(result.confidence).toBeGreaterThan(0);
    });
  });

  describe('Cache Management', () => {
    it('should clear cache through service', () => {
      const service = LanguageDetectionService.getInstance();
      
      service.detect('Test text');
      expect(service.getCacheStats().size).toBeGreaterThan(0);
      
      service.clearCache();
      expect(service.getCacheStats().size).toBe(0);
    });
  });

  describe('Configuration', () => {
    it('should configure detector through service', () => {
      const service = LanguageDetectionService.getInstance();
      
      service.configure(0.9, 15);
      
      // Configuration should be applied
      const result = service.detect('Test');
      expect(result).toBeDefined();
    });
  });
});

