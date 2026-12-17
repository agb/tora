/**
 * Language Detector
 * Detects the language of input text using franc.js
 */

import {
  LanguageDetectionResult,
  LanguageDetectionOptions,
} from "./types/LanguageTypes";
import { filterLanguage, normalizeLanguageCode } from "../utils/LanguageUtils";
import { logger } from "../utils/logger";

// franc function type
type FrancFunction = (text: string) => string;

// Lazy-loaded franc module
let francFunction: FrancFunction | null = null;
let francLoadAttempted = false;

/**
 * Load franc module dynamically (ESM module, use dynamic import)
 */
async function loadFrancAsync(): Promise<FrancFunction | null> {
  if (francFunction) {
    return francFunction;
  }

  if (francLoadAttempted) {
    return francFunction;
  }

  francLoadAttempted = true;

  try {
    // franc 6.x is ESM-only, use dynamic import
    const francModule = await import("franc");
    francFunction = francModule.franc;
    logger.info("franc module loaded successfully");
    return francFunction;
  } catch (error) {
    logger.warn("Failed to load franc module, using fallback detection", {
      error,
    });
    return null;
  }
}

/**
 * Load franc module synchronously (returns already loaded module or null)
 */
function loadFrancSync(): FrancFunction | null {
  return francFunction;
}

/**
 * Simple fallback language detection based on character patterns
 */
function fallbackDetection(text: string): string {
  // Turkish specific characters
  if (/[çğıöşü]/i.test(text)) {
    return "tur";
  }

  // Arabic script
  if (/[\u0600-\u06FF]/.test(text)) {
    return "ara";
  }

  // Chinese characters
  if (/[\u4E00-\u9FFF]/.test(text)) {
    return "zho";
  }

  // Japanese (Hiragana/Katakana)
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(text)) {
    return "jpn";
  }

  // Korean
  if (/[\uAC00-\uD7AF]/.test(text)) {
    return "kor";
  }

  // Cyrillic (Russian, etc.)
  if (/[\u0400-\u04FF]/.test(text)) {
    return "rus";
  }

  // Greek
  if (/[\u0370-\u03FF]/.test(text)) {
    return "ell";
  }

  // German specific
  if (/[äöüß]/i.test(text)) {
    return "deu";
  }

  // French specific
  if (/[àâçéèêëîïôûùüÿœæ]/i.test(text)) {
    return "fra";
  }

  // Spanish specific
  if (/[¿¡ñáéíóú]/i.test(text)) {
    return "spa";
  }

  // Default to English for Latin script
  return "eng";
}

/**
 * Cache entry for language detection results
 */
interface CacheEntry {
  result: LanguageDetectionResult;
  timestamp: number;
}

/**
 * Language Detector class
 */
export class LanguageDetector {
  private defaultConfidenceThreshold: number;
  private defaultMinTextLength: number;
  private cache: Map<string, CacheEntry>;
  private cacheMaxAge: number; // Cache TTL in milliseconds

  constructor(
    confidenceThreshold: number = 0.8,
    minTextLength: number = 10,
    cacheMaxAge: number = 3600000 // 1 hour
  ) {
    this.defaultConfidenceThreshold = confidenceThreshold;
    this.defaultMinTextLength = minTextLength;
    this.cache = new Map();
    this.cacheMaxAge = cacheMaxAge;
  }

  /**
   * Initialize the detector (load franc asynchronously)
   */
  public async initialize(): Promise<void> {
    await loadFrancAsync();
  }

  /**
   * Detect language of input text (async version)
   */
  public async detectAsync(
    text: string,
    options?: LanguageDetectionOptions
  ): Promise<LanguageDetectionResult> {
    return this.detect(text, options);
  }

  /**
   * Detect language of input text
   */
  public detect(
    text: string,
    options?: LanguageDetectionOptions
  ): LanguageDetectionResult {
    if (!text || typeof text !== "string") {
      return this.createUnknownResult("Invalid input text");
    }

    const normalizedText = text.trim();

    // Check minimum text length
    const minLength = options?.minTextLength ?? this.defaultMinTextLength;
    if (normalizedText.length < minLength) {
      logger.debug("Text too short for language detection", {
        length: normalizedText.length,
        minLength,
      });
      return this.createUnknownResult(
        `Text too short (${normalizedText.length} < ${minLength} characters)`
      );
    }

    // Check cache if enabled
    const useCache = options?.useCache !== false;
    if (useCache) {
      const cached = this.getCachedResult(normalizedText);
      if (cached) {
        logger.debug("Using cached language detection result", {
          language: cached.language,
          confidence: cached.confidence,
        });
        return this.applyFilters(cached, options);
      }
    }

    try {
      // Try to load and use franc
      const franc = loadFrancSync();
      let detected: string;

      if (franc) {
        detected = franc(normalizedText);
      } else {
        // Use fallback detection
        detected = fallbackDetection(normalizedText);
      }

      if (!detected || detected === "und") {
        return this.createUnknownResult("Language could not be detected");
      }

      // Convert ISO 639-3 to ISO 639-1 (franc returns ISO 639-3 codes)
      const languageCode = this.convertToIso6391(detected);

      // Get confidence score (franc doesn't provide this directly, so we estimate)
      const confidence = this.calculateConfidence(normalizedText, detected);

      const result: LanguageDetectionResult = {
        language: normalizeLanguageCode(languageCode),
        confidence,
        reliable:
          confidence >=
          (options?.confidenceThreshold ?? this.defaultConfidenceThreshold),
      };

      // Apply whitelist/blacklist filters
      const filteredResult = this.applyFilters(result, options);

      // Cache the result if enabled
      if (useCache && filteredResult.language !== "unknown") {
        this.cacheResult(normalizedText, filteredResult);
      }

      return filteredResult;
    } catch {
      logger.error("Language detection failed");
      return this.createUnknownResult("Language detection failed");
    }
  }

  /**
   * Convert ISO 639-3 code to ISO 639-1 code
   */
  private convertToIso6391(code6393: string): string {
    // Common ISO 639-3 to ISO 639-1 mappings
    const mapping: Record<string, string> = {
      eng: "en",
      tur: "tr",
      deu: "de",
      fra: "fr",
      spa: "es",
      ita: "it",
      por: "pt",
      rus: "ru",
      ara: "ar",
      zho: "zh",
      jpn: "ja",
      kor: "ko",
      hin: "hi",
      nld: "nl",
      pol: "pl",
      swe: "sv",
      dan: "da",
      nor: "no",
      fin: "fi",
      ces: "cs",
      hun: "hu",
      ron: "ro",
      ell: "el",
      heb: "he",
      tha: "th",
      vie: "vi",
      ind: "id",
      msa: "ms",
      ukr: "uk",
      bul: "bg",
      hrv: "hr",
      slk: "sk",
      slv: "sl",
      est: "et",
      lav: "lv",
      lit: "lt",
      mlt: "mt",
      gle: "ga",
      cym: "cy",
      isl: "is",
      mkd: "mk",
      sqi: "sq",
      srp: "sr",
      bos: "bs",
    };

    // If it's already ISO 639-1 (2 characters), return as is
    if (code6393.length === 2) {
      return code6393;
    }

    // Convert ISO 639-3 to ISO 639-1
    return mapping[code6393.toLowerCase()] || code6393;
  }

  /**
   * Calculate confidence score based on text characteristics
   */
  private calculateConfidence(text: string, _detectedLanguage: string): number {
    // Base confidence on text length
    // Longer text = higher confidence
    const lengthFactor = Math.min(text.length / 100, 1.0);

    // Base confidence starts at 0.5 and increases with length
    let confidence = 0.5 + lengthFactor * 0.4;

    // Boost confidence for very long text
    if (text.length > 200) {
      confidence = Math.min(confidence + 0.1, 0.95);
    }

    // Reduce confidence for very short text (even if above minimum)
    if (text.length < 20) {
      confidence = Math.max(confidence - 0.2, 0.3);
    }

    return Math.round(confidence * 100) / 100; // Round to 2 decimal places
  }

  /**
   * Apply whitelist/blacklist filters to detection result
   */
  private applyFilters(
    result: LanguageDetectionResult,
    options?: LanguageDetectionOptions
  ): LanguageDetectionResult {
    if (!options) {
      return result;
    }

    const filtered = filterLanguage(
      result.language,
      options.whitelist,
      options.blacklist
    );

    if (filtered === null) {
      // Language was filtered out
      return {
        language: "unknown",
        confidence: 0,
        reliable: false,
      };
    }

    return {
      ...result,
      language: filtered,
    };
  }

  /**
   * Create an unknown result
   */
  private createUnknownResult(reason?: string): LanguageDetectionResult {
    if (reason) {
      logger.debug("Language detection returned unknown", { reason });
    }

    return {
      language: "unknown",
      confidence: 0,
      reliable: false,
    };
  }

  /**
   * Get cached result if available and not expired
   */
  private getCachedResult(text: string): LanguageDetectionResult | null {
    const entry = this.cache.get(text);

    if (!entry) {
      return null;
    }

    // Check if cache entry is expired
    const age = Date.now() - entry.timestamp;
    if (age > this.cacheMaxAge) {
      this.cache.delete(text);
      return null;
    }

    return entry.result;
  }

  /**
   * Cache a detection result
   */
  private cacheResult(text: string, result: LanguageDetectionResult): void {
    // Limit cache size to prevent memory issues
    const maxCacheSize = 1000;

    if (this.cache.size >= maxCacheSize) {
      // Remove oldest entries (simple FIFO)
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(text, {
      result,
      timestamp: Date.now(),
    });
  }

  /**
   * Clear the detection cache
   */
  public clearCache(): void {
    this.cache.clear();
    logger.debug("Language detection cache cleared");
  }

  /**
   * Get cache statistics
   */
  public getCacheStats(): { size: number; maxAge: number } {
    return {
      size: this.cache.size,
      maxAge: this.cacheMaxAge,
    };
  }

  /**
   * Set confidence threshold
   */
  public setConfidenceThreshold(threshold: number): void {
    if (threshold < 0 || threshold > 1) {
      throw new Error("Confidence threshold must be between 0 and 1");
    }
    this.defaultConfidenceThreshold = threshold;
  }

  /**
   * Set minimum text length
   */
  public setMinTextLength(length: number): void {
    if (length < 0) {
      throw new Error("Minimum text length must be non-negative");
    }
    this.defaultMinTextLength = length;
  }
}
