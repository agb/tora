/**
 * Grammar correction related type definitions
 */

/**
 * A single correction suggestion
 */
export interface CorrectionSuggestion {
  /** Suggested replacement text */
  replacement: string;
  /** Confidence score (0-1) */
  confidence?: number;
}

/**
 * A grammar/spelling error match
 */
export interface CorrectionMatch {
  /** Error message/description */
  message: string;
  /** Short description of the error type */
  shortMessage?: string;
  /** Start offset in the original text */
  offset: number;
  /** Length of the erroneous text */
  length: number;
  /** The erroneous text */
  context: string;
  /** Array of suggested corrections */
  suggestions: CorrectionSuggestion[];
  /** Rule ID (e.g., 'SPELLING_RULE') */
  ruleId: string;
  /** Rule category (e.g., 'TYPOS', 'GRAMMAR') */
  category: string;
  /** Rule category ID */
  categoryId: string;
}

/**
 * Correction request
 */
export interface CorrectionRequest {
  /** Text to check for corrections */
  text: string;
  /** Language code (ISO 639-1) */
  language: string;
  /** Optional: Enabled rule categories */
  enabledCategories?: string[];
  /** Optional: Disabled rule categories */
  disabledCategories?: string[];
  /** Optional: Disabled specific rules */
  disabledRules?: string[];
}

/**
 * Correction result
 */
export interface CorrectionResult {
  /** Original text */
  originalText: string;
  /** Corrected text (with auto-corrections applied) */
  correctedText: string;
  /** Array of matches/errors found */
  matches: CorrectionMatch[];
  /** Whether any corrections were made */
  hasCorrestions: boolean;
  /** Language detected or used */
  language: string;
}

/**
 * Correction service configuration
 */
export interface CorrectionServiceConfig {
  /** API endpoint URL (optional, uses default if not provided) */
  endpoint?: string;
  /** API key (optional for public API) */
  apiKey?: string;
  /** Request timeout in milliseconds */
  timeout?: number;
  /** Maximum retries on failure */
  maxRetries?: number;
  /** Enable caching */
  enableCache?: boolean;
  /** Cache TTL in milliseconds */
  cacheTTL?: number;
}

/**
 * Correction error
 */
export class CorrectionError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode?: number,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'CorrectionError';
  }
}

/**
 * Rule categories for LanguageTool
 */
export const RULE_CATEGORIES = {
  GRAMMAR: 'GRAMMAR',
  TYPOS: 'TYPOS',
  PUNCTUATION: 'PUNCTUATION',
  CASING: 'CASING',
  STYLE: 'STYLE',
  SEMANTICS: 'SEMANTICS',
  REDUNDANCY: 'REDUNDANCY',
  CONFUSED_WORDS: 'CONFUSED_WORDS'
} as const;

export type RuleCategory = typeof RULE_CATEGORIES[keyof typeof RULE_CATEGORIES];

