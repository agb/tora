/**
 * Unit tests for TextProcessor
 */

import { TextProcessor } from '../core/TextProcessor';
import { ITranslationService } from '../services/TranslationService';
import { ICorrectionService } from '../services/CorrectionService';
import { preprocessText, isTextTooShort, isCodeText, isMostlyUrls } from '../utils/TextPreprocessor';
import { postprocessText, TextTransformations } from '../utils/TextPostprocessor';

// Mock franc module
jest.mock('franc', () => ({
  franc: jest.fn((text: string) => {
    const lowerText = text.toLowerCase();
    if (lowerText.includes('merhaba') || lowerText.includes('türkçe') || lowerText.includes('nasıl')) {
      return 'tur';
    }
    if (lowerText.includes('hello') || lowerText.includes('english') || lowerText.includes('world')) {
      return 'eng';
    }
    if (text.length < 10) {
      return 'und';
    }
    return 'eng';
  })
}));

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn()
  }
}));

describe('TextProcessor', () => {
  // Mock translation service
  const mockTranslationService: ITranslationService = {
    translate: jest.fn().mockResolvedValue({
      translatedText: 'Merhaba Dünya',
      detectedSourceLanguage: 'en',
      confidence: 0.9
    }),
    translateBatch: jest.fn(),
    isAvailable: jest.fn().mockReturnValue(true),
    getName: jest.fn().mockReturnValue('mock-translation')
  };

  // Mock correction service
  const mockCorrectionService: ICorrectionService = {
    check: jest.fn(),
    correct: jest.fn().mockResolvedValue({
      originalText: 'Merhaba dünya',
      correctedText: 'Merhaba Dünya',
      matches: [{ message: 'Capitalization', offset: 8, length: 5, context: '', suggestions: [{ replacement: 'Dünya' }], ruleId: 'CAP', category: 'Casing', categoryId: 'CASING' }],
      hasCorrestions: true,
      language: 'tr'
    }),
    isAvailable: jest.fn().mockReturnValue(true),
    getName: jest.fn().mockReturnValue('mock-correction'),
    clearCache: jest.fn()
  };

  describe('Initialization', () => {
    it('should create processor with default config', () => {
      const processor = new TextProcessor();
      const config = processor.getConfig();
      
      expect(config.targetLanguage).toBe('tr');
      expect(config.minTextLength).toBe(3);
    });

    it('should create processor with custom config', () => {
      const processor = new TextProcessor({
        targetLanguage: 'en',
        minTextLength: 5
      });
      const config = processor.getConfig();
      
      expect(config.targetLanguage).toBe('en');
      expect(config.minTextLength).toBe(5);
    });
  });

  describe('Text Processing', () => {
    it('should skip empty text', async () => {
      const processor = new TextProcessor();
      const result = await processor.processText('');
      
      expect(result.action).toBe('skipped');
      expect(result.reason).toContain('Empty');
    });

    it('should skip short text', async () => {
      const processor = new TextProcessor({ minTextLength: 10 });
      const result = await processor.processText('Hi');
      
      expect(result.action).toBe('skipped');
      expect(result.reason).toContain('short');
    });

    it('should skip code-like text', async () => {
      const processor = new TextProcessor({ skipCode: true });
      const result = await processor.processText('function test() { return true; }');
      
      expect(result.action).toBe('skipped');
      expect(result.reason).toContain('code');
    });

    it('should skip URL-heavy text', async () => {
      const processor = new TextProcessor({ skipUrls: true });
      const result = await processor.processText('https://example.com/path/to/resource');
      
      expect(result.action).toBe('skipped');
      expect(result.reason).toContain('URL');
    });

    it('should translate foreign language text', async () => {
      const processor = new TextProcessor(
        { targetLanguage: 'tr', enableTranslation: true },
        mockTranslationService
      );
      
      const result = await processor.processText('Hello World this is English text');
      
      expect(result.action).toBe('translated');
      expect(result.processedText).toBe('Merhaba Dünya');
      expect(result.detectedLanguage).toBe('en');
    });

    it('should correct grammar in target language', async () => {
      const processor = new TextProcessor(
        { targetLanguage: 'tr', enableGrammarCorrection: true },
        undefined,
        mockCorrectionService
      );
      
      const result = await processor.processText('Merhaba dünya nasılsın');
      
      expect(result.action).toBe('corrected');
      expect(result.detectedLanguage).toBe('tr');
    });

    it('should return unchanged when no services available', async () => {
      const processor = new TextProcessor({ targetLanguage: 'tr' });
      const result = await processor.processText('Hello World this is English');
      
      expect(result.action).toBe('unchanged');
      expect(result.reason).toContain('unavailable');
    });
  });

  describe('Configuration', () => {
    it('should update configuration', () => {
      const processor = new TextProcessor({ targetLanguage: 'tr' });
      
      processor.updateConfig({ targetLanguage: 'en', minTextLength: 10 });
      const config = processor.getConfig();
      
      expect(config.targetLanguage).toBe('en');
      expect(config.minTextLength).toBe(10);
    });

    it('should set translation service', () => {
      const processor = new TextProcessor();
      processor.setTranslationService(mockTranslationService);
      // No error means success
      expect(true).toBe(true);
    });

    it('should set correction service', () => {
      const processor = new TextProcessor();
      processor.setCorrectionService(mockCorrectionService);
      // No error means success
      expect(true).toBe(true);
    });
  });
});

describe('TextPreprocessor', () => {
  describe('preprocessText', () => {
    it('should trim whitespace', () => {
      const result = preprocessText('  Hello World  ', { trim: true });
      expect(result.text).toBe('Hello World');
    });

    it('should normalize whitespace', () => {
      const result = preprocessText('Hello    World', { normalizeWhitespace: true });
      expect(result.text).toBe('Hello World');
    });

    it('should preserve code blocks', () => {
      const result = preprocessText('Check this `code` out', { preserveCodeBlocks: true });
      expect(result.codeBlocks.length).toBe(1);
      expect(result.codeBlocks[0].original).toBe('`code`');
    });

    it('should extract URLs', () => {
      const result = preprocessText('Visit https://example.com please');
      expect(result.urls.length).toBe(1);
      expect(result.urls[0]).toBe('https://example.com');
    });

    it('should remove URLs when requested', () => {
      const result = preprocessText('Visit https://example.com please', { removeUrls: true, normalizeWhitespace: true });
      expect(result.text).toBe('Visit please');
    });
  });

  describe('isTextTooShort', () => {
    it('should return true for short text', () => {
      expect(isTextTooShort('Hi', 3)).toBe(true);
    });

    it('should return false for long enough text', () => {
      expect(isTextTooShort('Hello', 3)).toBe(false);
    });
  });

  describe('isCodeText', () => {
    it('should detect JavaScript code', () => {
      expect(isCodeText('function test() { return true; }')).toBe(true);
      expect(isCodeText('const x = 5;')).toBe(true);
      expect(isCodeText('import React from "react";')).toBe(true);
    });

    it('should not detect regular text', () => {
      expect(isCodeText('Hello World')).toBe(false);
      expect(isCodeText('This is a sentence.')).toBe(false);
    });
  });

  describe('isMostlyUrls', () => {
    it('should return true for URL-heavy text', () => {
      expect(isMostlyUrls('https://example.com/very/long/path')).toBe(true);
    });

    it('should return false for text with URLs', () => {
      expect(isMostlyUrls('Check out https://example.com for more info about this topic')).toBe(false);
    });
  });
});

describe('TextPostprocessor', () => {
  describe('postprocessText', () => {
    it('should restore code blocks', () => {
      const preprocessResult = {
        text: 'Check this __CODE_BLOCK_0__ out',
        original: 'Check this `code` out',
        codeBlocks: [{ placeholder: '__CODE_BLOCK_0__', original: '`code`' }],
        urls: [],
        modified: true
      };
      
      const result = postprocessText('Check this __CODE_BLOCK_0__ out', preprocessResult, { restoreCodeBlocks: true });
      expect(result).toBe('Check this `code` out');
    });
  });

  describe('TextTransformations', () => {
    it('should capitalize first letter', () => {
      expect(TextTransformations.capitalizeFirst('hello')).toBe('Hello');
    });

    it('should ensure period at end', () => {
      expect(TextTransformations.ensurePeriod('Hello')).toBe('Hello.');
      expect(TextTransformations.ensurePeriod('Hello.')).toBe('Hello.');
    });

    it('should normalize spaces', () => {
      expect(TextTransformations.normalizeSpaces('Hello    World')).toBe('Hello World');
    });

    it('should fix punctuation', () => {
      expect(TextTransformations.fixPunctuation('Hello ,World')).toBe('Hello, World');
    });
  });
});

