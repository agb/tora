/**
 * Language utility functions
 */

import { LanguageInfo } from '../core/types/LanguageTypes';

/**
 * Map of ISO 639-1 language codes to language names
 */
const LANGUAGE_NAMES: Record<string, string> = {
  'tr': 'Turkish',
  'en': 'English',
  'de': 'German',
  'fr': 'French',
  'es': 'Spanish',
  'it': 'Italian',
  'pt': 'Portuguese',
  'ru': 'Russian',
  'ar': 'Arabic',
  'zh': 'Chinese',
  'ja': 'Japanese',
  'ko': 'Korean',
  'hi': 'Hindi',
  'nl': 'Dutch',
  'pl': 'Polish',
  'sv': 'Swedish',
  'da': 'Danish',
  'no': 'Norwegian',
  'fi': 'Finnish',
  'cs': 'Czech',
  'hu': 'Hungarian',
  'ro': 'Romanian',
  'el': 'Greek',
  'he': 'Hebrew',
  'th': 'Thai',
  'vi': 'Vietnamese',
  'id': 'Indonesian',
  'ms': 'Malay',
  'uk': 'Ukrainian',
  'bg': 'Bulgarian',
  'hr': 'Croatian',
  'sk': 'Slovak',
  'sl': 'Slovenian',
  'et': 'Estonian',
  'lv': 'Latvian',
  'lt': 'Lithuanian',
  'mt': 'Maltese',
  'ga': 'Irish',
  'cy': 'Welsh',
  'is': 'Icelandic',
  'mk': 'Macedonian',
  'sq': 'Albanian',
  'sr': 'Serbian',
  'bs': 'Bosnian',
  'me': 'Montenegrin',
  'unknown': 'Unknown'
};

/**
 * Get language name from ISO 639-1 code
 */
export function getLanguageName(code: string): string {
  return LANGUAGE_NAMES[code.toLowerCase()] || code;
}

/**
 * Get language information from code
 */
export function getLanguageInfo(code: string): LanguageInfo {
  return {
    code: code.toLowerCase(),
    name: getLanguageName(code)
  };
}

/**
 * Check if a language code is valid
 */
export function isValidLanguageCode(code: string): boolean {
  return code.toLowerCase() in LANGUAGE_NAMES || code.toLowerCase() === 'unknown';
}

/**
 * Normalize language code to ISO 639-1 format
 */
export function normalizeLanguageCode(code: string): string {
  const normalized = code.toLowerCase().trim();
  
  // Handle common variations
  const variations: Record<string, string> = {
    'turkish': 'tr',
    'english': 'en',
    'german': 'de',
    'french': 'fr',
    'spanish': 'es',
    'italian': 'it',
    'portuguese': 'pt',
    'russian': 'ru',
    'arabic': 'ar',
    'chinese': 'zh',
    'japanese': 'ja',
    'korean': 'ko',
    'hindi': 'hi'
  };
  
  if (variations[normalized]) {
    return variations[normalized];
  }
  
  return normalized;
}

/**
 * Check if language code is in whitelist
 */
export function isInWhitelist(code: string, whitelist?: string[]): boolean {
  if (!whitelist || whitelist.length === 0) {
    return true; // No whitelist means all languages allowed
  }
  
  return whitelist.map(c => c.toLowerCase()).includes(code.toLowerCase());
}

/**
 * Check if language code is in blacklist
 */
export function isInBlacklist(code: string, blacklist?: string[]): boolean {
  if (!blacklist || blacklist.length === 0) {
    return false; // No blacklist means no languages blocked
  }
  
  return blacklist.map(c => c.toLowerCase()).includes(code.toLowerCase());
}

/**
 * Filter language code based on whitelist and blacklist
 */
export function filterLanguage(code: string, whitelist?: string[], blacklist?: string[]): string | null {
  const normalized = normalizeLanguageCode(code);
  
  if (isInBlacklist(normalized, blacklist)) {
    return null;
  }
  
  if (!isInWhitelist(normalized, whitelist)) {
    return null;
  }
  
  return normalized;
}

