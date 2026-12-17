/**
 * Clipboard utility functions
 */

import { ClipboardContent, ClipboardContentType } from '../core/types/ClipboardTypes';

/**
 * Check if text is valid for processing
 */
export function isValidTextForProcessing(
  text: string | undefined,
  minLength: number = 3,
  maxLength: number = 10000
): boolean {
  if (!text || typeof text !== 'string') {
    return false;
  }
  
  const trimmed = text.trim();
  return trimmed.length >= minLength && trimmed.length <= maxLength;
}

/**
 * Sanitize clipboard text
 */
export function sanitizeClipboardText(text: string): string {
  if (!text) {
    return '';
  }
  
  // Remove null characters
  let sanitized = text.replace(/\0/g, '');
  
  // Normalize line endings
  sanitized = sanitized.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  
  // Remove control characters (except newlines and tabs)
  // eslint-disable-next-line no-control-regex
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  
  return sanitized;
}

/**
 * Compare clipboard contents
 */
export function areContentsEqual(
  content1: ClipboardContent | undefined,
  content2: ClipboardContent | undefined
): boolean {
  if (!content1 && !content2) {
    return true;
  }
  
  if (!content1 || !content2) {
    return false;
  }
  
  if (content1.type !== content2.type) {
    return false;
  }
  
  return content1.text === content2.text;
}

/**
 * Create clipboard content from text
 */
export function createTextContent(text: string): ClipboardContent {
  return {
    type: 'text',
    text: sanitizeClipboardText(text),
    timestamp: Date.now()
  };
}

/**
 * Detect content type from clipboard data
 */
export function detectContentType(data: {
  text?: string;
  html?: string;
  rtf?: string;
  files?: unknown[];
  image?: unknown;
}): ClipboardContentType {
  if (data.image) {
    return 'image';
  }
  
  if (data.files && data.files.length > 0) {
    return 'files';
  }
  
  if (data.html) {
    return 'html';
  }
  
  if (data.rtf) {
    return 'rtf';
  }
  
  if (data.text) {
    return 'text';
  }
  
  return 'unknown';
}

/**
 * Extract plain text from HTML
 */
export function extractTextFromHtml(html: string): string {
  // Simple HTML tag removal
  // In a real implementation, you'd use a proper HTML parser
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Calculate text hash for comparison
 */
export function calculateTextHash(text: string): string {
  // Simple hash for comparison purposes
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return hash.toString(36);
}

/**
 * Debounce function
 */
export function debounce<T extends unknown[]>(
  func: (...args: T) => void,
  delay: number
): (...args: T) => void {
  // eslint-disable-next-line no-undef
  let timeoutId: NodeJS.Timeout | null = null;
  
  return (...args: T) => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    
    timeoutId = setTimeout(() => {
      func(...args);
      timeoutId = null;
    }, delay);
  };
}

/**
 * Throttle function
 */
export function throttle<T extends unknown[]>(
  func: (...args: T) => void,
  limit: number
): (...args: T) => void {
  let inThrottle = false;
  
  return (...args: T) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
      }, limit);
    }
  };
}

