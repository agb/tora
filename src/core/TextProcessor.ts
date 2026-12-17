/**
 * Text Processor - Core Engine
 * Orchestrates language detection, translation, and grammar correction
 */

import { LanguageDetector } from './LanguageDetector';
import { LanguageDetectionResult } from './types/LanguageTypes';
import { ITranslationService } from '../services/TranslationService';
import { ICorrectionService } from '../services/CorrectionService';
import { TranslationError, TranslationResult } from './types/TranslationTypes';
import { CorrectionError, CorrectionResult } from './types/CorrectionTypes';
import { preprocessText, PreprocessResult, isTextTooShort, isCodeText, isMostlyUrls } from '../utils/TextPreprocessor';
import { postprocessText } from '../utils/TextPostprocessor';
import { logger } from '../utils/logger';

/**
 * Text processing configuration
 */
export interface TextProcessorConfig {
  /** Target language code (ISO 639-1) */
  targetLanguage: string;
  /** Minimum text length for processing */
  minTextLength?: number;
  /** Maximum text length for processing */
  maxTextLength?: number;
  /** Skip code-like text */
  skipCode?: boolean;
  /** Skip URL-heavy text */
  skipUrls?: boolean;
  /** Enable grammar correction for target language */
  enableGrammarCorrection?: boolean;
  /** Enable translation for non-target languages */
  enableTranslation?: boolean;
  /** Confidence threshold for language detection */
  confidenceThreshold?: number;
  /** Optional language allow/deny lists */
  whitelist?: string[];
  blacklist?: string[];
}

/**
 * Text processing result
 */
export interface TextProcessingResult {
  /** Original input text */
  originalText: string;
  /** Processed output text */
  processedText: string;
  /** Detected source language */
  detectedLanguage: string;
  /** Language detection confidence */
  confidence: number;
  /** Processing action taken */
  action: 'translated' | 'corrected' | 'skipped' | 'unchanged';
  /** Reason for action (if skipped) */
  reason?: string;
  /** Translation result (if translated) */
  translationResult?: TranslationResult;
  /** Correction result (if corrected) */
  correctionResult?: CorrectionResult;
}

/**
 * Default text processor configuration
 */
const DEFAULT_CONFIG: TextProcessorConfig = {
  targetLanguage: 'tr',
  minTextLength: 3,
  maxTextLength: 10000,
  skipCode: true,
  skipUrls: true,
  enableGrammarCorrection: true,
  enableTranslation: true,
  confidenceThreshold: 0.5
};

/**
 * Text Processor class
 */
type GrammarService = Pick<ICorrectionService, 'correct' | 'isAvailable'>;

export class TextProcessor {
  private config: TextProcessorConfig;
  private languageDetector: LanguageDetector;
  private translationService?: ITranslationService;
  private correctionService?: GrammarService;

  constructor(
    config: Partial<TextProcessorConfig> = {},
    translationService?: ITranslationService,
    correctionService?: GrammarService
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.languageDetector = new LanguageDetector(
      this.config.confidenceThreshold,
      this.config.minTextLength
    );
    this.translationService = translationService;
    this.correctionService = correctionService;
  }

  /**
   * Initialize the processor (load dependencies)
   */
  public async initialize(): Promise<void> {
    await this.languageDetector.initialize();
  }

  /**
   * Process text based on detected language and configuration
   */
  public async processText(text: string): Promise<TextProcessingResult> {
    // Initialize language detector if not already done
    await this.languageDetector.initialize();

    // Handle empty or invalid input
    if (!text || typeof text !== 'string') {
      return this.createSkippedResult(text || '', 'Empty or invalid input');
    }

    // Preprocess text
    const preprocessResult = preprocessText(text, {
      trim: true,
      normalizeWhitespace: true,
      preserveCodeBlocks: true
    });

    // Check if text is too short
    if (isTextTooShort(preprocessResult.text, this.config.minTextLength)) {
      return this.createSkippedResult(text, 'Text too short');
    }

    if (preprocessResult.text.length > (this.config.maxTextLength ?? 10000)) {
      return this.createSkippedResult(text, 'Text too long');
    }

    // Check if text is code
    if (this.config.skipCode && isCodeText(preprocessResult.text)) {
      return this.createSkippedResult(text, 'Text appears to be code');
    }

    // Check if text is mostly URLs
    if (this.config.skipUrls && isMostlyUrls(preprocessResult.text)) {
      return this.createSkippedResult(text, 'Text is mostly URLs');
    }

    // Detect language (async)
    const detectionResult = await this.languageDetector.detectAsync(preprocessResult.text, {
      confidenceThreshold: this.config.confidenceThreshold,
      whitelist: this.config.whitelist,
      blacklist: this.config.blacklist,
    });

    logger.debug('Language detected', {
      language: detectionResult.language,
      confidence: detectionResult.confidence,
      reliable: detectionResult.reliable
    });

    // Determine action based on detected language
    if (detectionResult.language === 'unknown') {
      return this.createUnchangedResult(text, detectionResult, 'Language could not be detected');
    }

    // If text is in target language, apply grammar correction
    if (this.isTargetLanguage(detectionResult.language)) {
      return this.handleTargetLanguage(text, preprocessResult, detectionResult);
    }

    // If text is in different language, translate
    return this.handleForeignLanguage(text, preprocessResult, detectionResult);
  }

  /**
   * Handle text that is in the target language
   */
  private async handleTargetLanguage(
    originalText: string,
    preprocessResult: PreprocessResult,
    detectionResult: LanguageDetectionResult
  ): Promise<TextProcessingResult> {
    // If grammar correction is disabled or service not available
    if (!this.config.enableGrammarCorrection) {
      return this.createUnchangedResult(originalText, detectionResult, 'Text is already in the target language. Grammar correction is off.');
    }
    if (!this.correctionService?.isAvailable()) {
      return this.createUnchangedResult(originalText, detectionResult,
        'For grammar correction in this language, select OpenAI, DeepSeek, Anthropic or Gemini in Settings.');
    }

    try {
      const correctionResult = await this.correctionService.correct({
        text: preprocessResult.text,
        language: detectionResult.language
      });

      if (correctionResult.hasCorrestions) {
        // Apply postprocessing
        const processedText = postprocessText(
          correctionResult.correctedText,
          preprocessResult,
          { restoreCodeBlocks: true }
        );

        return {
          originalText,
          processedText,
          detectedLanguage: detectionResult.language,
          confidence: detectionResult.confidence,
          action: 'corrected',
          correctionResult
        };
      }

      return this.createUnchangedResult(originalText, detectionResult, 'No corrections needed');
    } catch (error) {
      const reason = (error instanceof TranslationError || error instanceof CorrectionError) &&
        ['AUTHENTICATION_ERROR', 'RATE_LIMIT_EXCEEDED'].includes(error.code)
        ? error.message : 'Could not check grammar. Check the provider settings and try again.';
      return this.createUnchangedResult(originalText, detectionResult, reason);
    }
  }

  /**
   * Handle text that is in a foreign language
   */
  private async handleForeignLanguage(
    originalText: string,
    preprocessResult: PreprocessResult,
    detectionResult: LanguageDetectionResult
  ): Promise<TextProcessingResult> {
    // If translation is disabled or service not available
    if (!this.config.enableTranslation || !this.translationService?.isAvailable()) {
      return this.createUnchangedResult(originalText, detectionResult, 'Translation disabled or unavailable');
    }

    try {
      const translationResult = await this.translationService.translate({
        text: preprocessResult.text,
        sourceLanguage: detectionResult.language,
        targetLanguage: this.config.targetLanguage
      });

      // Apply postprocessing
      const processedText = postprocessText(
        translationResult.translatedText,
        preprocessResult,
        { restoreCodeBlocks: true }
      );

      return {
        originalText,
        processedText,
        detectedLanguage: detectionResult.language,
        confidence: detectionResult.confidence,
        action: 'translated',
        translationResult
      };
    } catch (error) {
      const reason = error instanceof TranslationError &&
        ['AUTHENTICATION_ERROR', 'RATE_LIMIT_EXCEEDED', 'NO_TRANSLATION'].includes(error.code)
        ? error.message : 'Translation failed';
      return this.createUnchangedResult(originalText, detectionResult, reason);
    }
  }

  /**
   * Check if language matches target language
   */
  private isTargetLanguage(language: string): boolean {
    return language.toLowerCase() === this.config.targetLanguage.toLowerCase();
  }

  /**
   * Create a skipped result
   */
  private createSkippedResult(text: string, reason: string): TextProcessingResult {
    return {
      originalText: text,
      processedText: text,
      detectedLanguage: 'unknown',
      confidence: 0,
      action: 'skipped',
      reason
    };
  }

  /**
   * Create an unchanged result
   */
  private createUnchangedResult(
    text: string,
    detectionResult: LanguageDetectionResult,
    reason: string
  ): TextProcessingResult {
    return {
      originalText: text,
      processedText: text,
      detectedLanguage: detectionResult.language,
      confidence: detectionResult.confidence,
      action: 'unchanged',
      reason
    };
  }

  /**
   * Update configuration
   */
  public updateConfig(config: Partial<TextProcessorConfig>): void {
    this.config = { ...this.config, ...config };
    
    if (config.confidenceThreshold !== undefined) {
      this.languageDetector.setConfidenceThreshold(config.confidenceThreshold);
    }
    
    if (config.minTextLength !== undefined) {
      this.languageDetector.setMinTextLength(config.minTextLength);
    }
  }

  /**
   * Get current configuration
   */
  public getConfig(): TextProcessorConfig {
    return { ...this.config };
  }

  public async detectLanguage(text: string): Promise<LanguageDetectionResult> {
    await this.languageDetector.initialize();
    return this.languageDetector.detectAsync(text, {
      confidenceThreshold: this.config.confidenceThreshold,
      minTextLength: this.config.minTextLength,
      whitelist: this.config.whitelist,
      blacklist: this.config.blacklist,
    });
  }

  /**
   * Set translation service
   */
  public setTranslationService(service: ITranslationService): void {
    this.translationService = service;
  }

  /**
   * Set correction service
   */
  public setCorrectionService(service: ICorrectionService): void {
    this.correctionService = service;
  }
}
