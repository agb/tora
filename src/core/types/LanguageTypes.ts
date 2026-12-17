/**
 * Language-related type definitions
 */

/**
 * Language detection result
 */
export interface LanguageDetectionResult {
  /** Detected language code (ISO 639-1) or 'unknown' */
  language: string;
  /** Confidence score (0-1) */
  confidence: number;
  /** Whether the detection is reliable (above threshold) */
  reliable: boolean;
}

/**
 * Language detection options
 */
export interface LanguageDetectionOptions {
  /** Minimum confidence threshold (0-1), default: 0.8 */
  confidenceThreshold?: number;
  /** Minimum text length for detection, default: 10 */
  minTextLength?: number;
  /** List of allowed language codes (whitelist) */
  whitelist?: string[];
  /** List of disallowed language codes (blacklist) */
  blacklist?: string[];
  /** Whether to use caching, default: true */
  useCache?: boolean;
}

/**
 * Supported language information
 */
export interface LanguageInfo {
  /** ISO 639-1 language code */
  code: string;
  /** Language name */
  name: string;
  /** ISO 639-2/T language code */
  code3?: string;
}

