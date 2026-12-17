/**
 * Text preprocessing utilities
 * Prepares text for processing by cleaning and normalizing
 */

/**
 * Preprocessing options
 */
export interface PreprocessingOptions {
  /** Trim whitespace */
  trim?: boolean;
  /** Normalize whitespace (collapse multiple spaces) */
  normalizeWhitespace?: boolean;
  /** Remove URLs */
  removeUrls?: boolean;
  /** Remove email addresses */
  removeEmails?: boolean;
  /** Preserve code blocks (backtick-enclosed) */
  preserveCodeBlocks?: boolean;
  /** Remove special characters */
  removeSpecialChars?: boolean;
}

/**
 * Default preprocessing options
 */
export const DEFAULT_PREPROCESSING_OPTIONS: PreprocessingOptions = {
  trim: true,
  normalizeWhitespace: true,
  removeUrls: false,
  removeEmails: false,
  preserveCodeBlocks: true,
  removeSpecialChars: false
};

/**
 * Code block placeholder
 */
interface CodeBlockPlaceholder {
  placeholder: string;
  original: string;
}

/**
 * Text preprocessor result
 */
export interface PreprocessResult {
  /** Processed text */
  text: string;
  /** Original text */
  original: string;
  /** Extracted code blocks (if preserved) */
  codeBlocks: CodeBlockPlaceholder[];
  /** Extracted URLs */
  urls: string[];
  /** Was the text modified */
  modified: boolean;
}

/**
 * URL regex pattern
 */
const URL_PATTERN = /https?:\/\/[^\s]+/g;

/**
 * Email regex pattern
 */
const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

/**
 * Code block regex pattern (backtick-enclosed)
 */
const CODE_BLOCK_PATTERN = /`[^`]+`|```[\s\S]*?```/g;

/**
 * Preprocess text for processing
 */
export function preprocessText(
  text: string,
  options: PreprocessingOptions = DEFAULT_PREPROCESSING_OPTIONS
): PreprocessResult {
  if (!text || typeof text !== 'string') {
    return {
      text: '',
      original: text || '',
      codeBlocks: [],
      urls: [],
      modified: false
    };
  }

  const original = text;
  let processed = text;
  const codeBlocks: CodeBlockPlaceholder[] = [];
  const urls: string[] = [];

  // Extract and replace code blocks with placeholders
  if (options.preserveCodeBlocks) {
    let codeBlockIndex = 0;
    processed = processed.replace(CODE_BLOCK_PATTERN, (match) => {
      const placeholder = `__CODE_BLOCK_${codeBlockIndex}__`;
      codeBlocks.push({ placeholder, original: match });
      codeBlockIndex++;
      return placeholder;
    });
  }

  // Extract URLs
  const urlMatches = processed.match(URL_PATTERN);
  if (urlMatches) {
    urls.push(...urlMatches);
  }

  // Remove URLs if requested
  if (options.removeUrls) {
    processed = processed.replace(URL_PATTERN, '');
  }

  // Remove emails if requested
  if (options.removeEmails) {
    processed = processed.replace(EMAIL_PATTERN, '');
  }

  // Normalize whitespace
  if (options.normalizeWhitespace) {
    processed = processed.replace(/\s+/g, ' ');
  }

  // Trim whitespace
  if (options.trim) {
    processed = processed.trim();
  }

  return {
    text: processed,
    original,
    codeBlocks,
    urls,
    modified: processed !== original
  };
}

/**
 * Check if text is too short for processing
 */
export function isTextTooShort(text: string, minLength: number = 3): boolean {
  return !text || text.trim().length < minLength;
}

/**
 * Check if text appears to be code
 */
export function isCodeText(text: string): boolean {
  // Check for common code indicators
  const codeIndicators = [
    /^[\s]*[{}[\]();]/, // Starts with brackets
    /function\s+\w+\s*\(/, // Function declaration
    /const\s+\w+\s*=/, // Const declaration
    /let\s+\w+\s*=/, // Let declaration
    /var\s+\w+\s*=/, // Var declaration
    /import\s+.*\s+from/, // Import statement
    /export\s+(default\s+)?/, // Export statement
    /class\s+\w+/, // Class declaration
    /if\s*\(.*\)\s*{/, // If statement
    /for\s*\(.*\)\s*{/, // For loop
    /while\s*\(.*\)\s*{/, // While loop
    /=>/, // Arrow function
    /\w+\.\w+\(/, // Method call
  ];

  return codeIndicators.some(pattern => pattern.test(text));
}

/**
 * Check if text is mostly URLs
 */
export function isMostlyUrls(text: string): boolean {
  const urls = text.match(URL_PATTERN) || [];
  const urlLength = urls.join('').length;
  return urlLength > text.length * 0.7;
}

/**
 * Extract meaningful text from mixed content
 */
export function extractMeaningfulText(text: string): string {
  // Remove URLs
  let result = text.replace(URL_PATTERN, '');
  
  // Remove email addresses
  result = result.replace(EMAIL_PATTERN, '');
  
  // Remove code blocks
  result = result.replace(CODE_BLOCK_PATTERN, '');
  
  // Normalize whitespace
  result = result.replace(/\s+/g, ' ').trim();
  
  return result;
}

