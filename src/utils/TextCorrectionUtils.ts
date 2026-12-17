/**
 * Text correction utility functions
 */

import { CorrectionMatch, CorrectionResult } from '../core/types/CorrectionTypes';

/**
 * Apply a single correction to text
 */
export function applyCorrection(
  text: string,
  offset: number,
  length: number,
  replacement: string
): string {
  return text.substring(0, offset) + replacement + text.substring(offset + length);
}

/**
 * Apply multiple corrections to text (sorted by offset descending)
 */
export function applyCorrections(
  text: string,
  corrections: Array<{ offset: number; length: number; replacement: string }>
): string {
  // Sort by offset descending to maintain correct positions
  const sorted = [...corrections].sort((a, b) => b.offset - a.offset);
  
  let result = text;
  for (const correction of sorted) {
    result = applyCorrection(result, correction.offset, correction.length, correction.replacement);
  }
  
  return result;
}

/**
 * Get highlighted text showing corrections
 */
export function highlightCorrections(
  text: string,
  matches: CorrectionMatch[],
  highlightStart: string = '**',
  highlightEnd: string = '**'
): string {
  if (matches.length === 0) {
    return text;
  }

  // Sort by offset ascending
  const sorted = [...matches].sort((a, b) => a.offset - b.offset);
  
  let result = '';
  let lastEnd = 0;

  for (const match of sorted) {
    // Add text before this match
    result += text.substring(lastEnd, match.offset);
    
    // Add highlighted error text
    const errorText = text.substring(match.offset, match.offset + match.length);
    result += highlightStart + errorText + highlightEnd;
    
    lastEnd = match.offset + match.length;
  }

  // Add remaining text
  result += text.substring(lastEnd);
  
  return result;
}

/**
 * Get summary of corrections
 */
export function getCorrectionSummary(result: CorrectionResult): {
  totalErrors: number;
  grammarErrors: number;
  spellingErrors: number;
  styleErrors: number;
  otherErrors: number;
} {
  const summary = {
    totalErrors: result.matches.length,
    grammarErrors: 0,
    spellingErrors: 0,
    styleErrors: 0,
    otherErrors: 0
  };

  for (const match of result.matches) {
    const categoryId = match.categoryId.toUpperCase();
    
    if (categoryId.includes('GRAMMAR')) {
      summary.grammarErrors++;
    } else if (categoryId.includes('TYPO') || categoryId.includes('SPELL')) {
      summary.spellingErrors++;
    } else if (categoryId.includes('STYLE')) {
      summary.styleErrors++;
    } else {
      summary.otherErrors++;
    }
  }

  return summary;
}

/**
 * Filter matches by category
 */
export function filterMatchesByCategory(
  matches: CorrectionMatch[],
  categories: string[]
): CorrectionMatch[] {
  const normalizedCategories = categories.map(c => c.toUpperCase());
  
  return matches.filter(match => 
    normalizedCategories.some(cat => 
      match.categoryId.toUpperCase().includes(cat) ||
      match.category.toUpperCase().includes(cat)
    )
  );
}

/**
 * Exclude matches by category
 */
export function excludeMatchesByCategory(
  matches: CorrectionMatch[],
  categories: string[]
): CorrectionMatch[] {
  const normalizedCategories = categories.map(c => c.toUpperCase());
  
  return matches.filter(match => 
    !normalizedCategories.some(cat => 
      match.categoryId.toUpperCase().includes(cat) ||
      match.category.toUpperCase().includes(cat)
    )
  );
}

/**
 * Group matches by category
 */
export function groupMatchesByCategory(
  matches: CorrectionMatch[]
): Record<string, CorrectionMatch[]> {
  const groups: Record<string, CorrectionMatch[]> = {};
  
  for (const match of matches) {
    const category = match.category;
    if (!groups[category]) {
      groups[category] = [];
    }
    groups[category].push(match);
  }
  
  return groups;
}

/**
 * Calculate text similarity (simple Levenshtein-based ratio)
 */
export function calculateTextSimilarity(text1: string, text2: string): number {
  if (text1 === text2) {
    return 1;
  }
  
  if (text1.length === 0 || text2.length === 0) {
    return 0;
  }

  const maxLen = Math.max(text1.length, text2.length);
  const distance = levenshteinDistance(text1, text2);
  
  return 1 - (distance / maxLen);
}

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(str1: string, str2: string): number {
  const m = str1.length;
  const n = str2.length;
  
  const dp: number[][] = Array(m + 1).fill(null).map(() => Array(n + 1).fill(0));
  
  for (let i = 0; i <= m; i++) {
    dp[i][0] = i;
  }
  
  for (let j = 0; j <= n; j++) {
    dp[0][j] = j;
  }
  
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,     // deletion
          dp[i][j - 1] + 1,     // insertion
          dp[i - 1][j - 1] + 1  // substitution
        );
      }
    }
  }
  
  return dp[m][n];
}

