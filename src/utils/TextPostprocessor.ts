/**
 * Text postprocessing utilities
 * Restores formatting and applies final transformations
 */

import { PreprocessResult } from './TextPreprocessor';

/**
 * Postprocessing options
 */
export interface PostprocessingOptions {
  /** Restore code blocks */
  restoreCodeBlocks?: boolean;
  /** Preserve original line breaks */
  preserveLineBreaks?: boolean;
  /** Trim final result */
  trimResult?: boolean;
}

/**
 * Default postprocessing options
 */
export const DEFAULT_POSTPROCESSING_OPTIONS: PostprocessingOptions = {
  restoreCodeBlocks: true,
  preserveLineBreaks: true,
  trimResult: true
};

/**
 * Postprocess text after processing
 */
export function postprocessText(
  processedText: string,
  preprocessResult: PreprocessResult,
  options: PostprocessingOptions = DEFAULT_POSTPROCESSING_OPTIONS
): string {
  if (!processedText) {
    return processedText;
  }

  let result = processedText;

  // Restore code blocks
  if (options.restoreCodeBlocks && preprocessResult.codeBlocks.length > 0) {
    for (const block of preprocessResult.codeBlocks) {
      result = result.replace(block.placeholder, block.original);
    }
  }

  // Trim result
  if (options.trimResult) {
    result = result.trim();
  }

  return result;
}

/**
 * Preserve formatting from original text
 */
export function preserveFormatting(
  originalText: string,
  processedText: string
): string {
  // If lengths are similar, try to preserve case at sentence starts
  if (Math.abs(originalText.length - processedText.length) < originalText.length * 0.1) {
    return preserveSentenceCase(originalText, processedText);
  }
  
  return processedText;
}

/**
 * Preserve sentence case from original text
 */
function preserveSentenceCase(originalText: string, processedText: string): string {
  // Find sentence starts in original text
  const sentenceStarts = findSentenceStarts(originalText);
  
  let result = processedText;
  
  // Apply capitalization at sentence starts
  for (const index of sentenceStarts) {
    if (index < result.length) {
      result = result.substring(0, index) + 
               result.charAt(index).toUpperCase() + 
               result.substring(index + 1);
    }
  }
  
  return result;
}

/**
 * Find indices where sentences start
 */
function findSentenceStarts(text: string): number[] {
  const starts: number[] = [0]; // First character is always a sentence start
  
  const sentenceEnders = /[.!?]\s+/g;
  let match;
  
  while ((match = sentenceEnders.exec(text)) !== null) {
    const nextCharIndex = match.index + match[0].length;
    if (nextCharIndex < text.length) {
      starts.push(nextCharIndex);
    }
  }
  
  return starts;
}

/**
 * Merge processed text with original formatting
 */
export function mergeWithOriginalFormatting(
  originalText: string,
  processedText: string
): string {
  // Preserve leading/trailing whitespace
  const leadingMatch = originalText.match(/^(\s*)/);
  const trailingMatch = originalText.match(/(\s*)$/);
  
  const leading = leadingMatch ? leadingMatch[1] : '';
  const trailing = trailingMatch ? trailingMatch[1] : '';
  
  return leading + processedText.trim() + trailing;
}

/**
 * Apply text transformations
 */
export function applyTransformations(
  text: string,
  transformations: Array<(text: string) => string>
): string {
  return transformations.reduce((result, transform) => transform(result), text);
}

/**
 * Common text transformations
 */
export const TextTransformations = {
  /**
   * Capitalize first letter
   */
  capitalizeFirst: (text: string): string => {
    if (!text) return text;
    return text.charAt(0).toUpperCase() + text.slice(1);
  },

  /**
   * Ensure text ends with period
   */
  ensurePeriod: (text: string): string => {
    if (!text) return text;
    const trimmed = text.trim();
    if (!/[.!?]$/.test(trimmed)) {
      return trimmed + '.';
    }
    return trimmed;
  },

  /**
   * Remove extra spaces
   */
  normalizeSpaces: (text: string): string => {
    return text.replace(/\s+/g, ' ').trim();
  },

  /**
   * Fix common punctuation issues
   */
  fixPunctuation: (text: string): string => {
    return text
      .replace(/\s+([.,!?;:])/g, '$1') // Remove space before punctuation
      .replace(/([.,!?;:])([^\s])/g, '$1 $2'); // Add space after punctuation
  }
};

