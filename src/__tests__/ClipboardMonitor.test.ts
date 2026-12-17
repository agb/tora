/**
 * Unit tests for ClipboardMonitor
 */

import { ClipboardMonitor } from '../services/ClipboardMonitor';
import { ClipboardError } from '../core/types/ClipboardTypes';
import {
  isValidTextForProcessing,
  sanitizeClipboardText,
  areContentsEqual,
  createTextContent,
  calculateTextHash,
  debounce,
  throttle,
  extractTextFromHtml
} from '../utils/ClipboardUtils';

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn()
  }
}));

describe('ClipboardMonitor', () => {
  describe('Initialization', () => {
    it('should create monitor with default config', () => {
      const monitor = new ClipboardMonitor();
      const config = monitor.getConfig();
      
      expect(config.pollingInterval).toBe(500);
      expect(config.debounceDelay).toBe(300);
      expect(config.autoProcess).toBe(true);
    });

    it('should create monitor with custom config', () => {
      const monitor = new ClipboardMonitor({
        pollingInterval: 1000,
        debounceDelay: 500
      });
      const config = monitor.getConfig();
      
      expect(config.pollingInterval).toBe(1000);
      expect(config.debounceDelay).toBe(500);
    });
  });

  describe('State Management', () => {
    it('should start in idle state', () => {
      const monitor = new ClipboardMonitor();
      expect(monitor.getState()).toBe('idle');
    });

    it('should transition to monitoring state on start', () => {
      const mockRead = jest.fn().mockResolvedValue('');
      const monitor = new ClipboardMonitor({}, mockRead);
      
      monitor.start();
      expect(monitor.getState()).toBe('monitoring');
      monitor.stop();
    });

    it('should transition to idle state on stop', () => {
      const mockRead = jest.fn().mockResolvedValue('');
      const monitor = new ClipboardMonitor({}, mockRead);
      
      monitor.start();
      monitor.stop();
      expect(monitor.getState()).toBe('idle');
    });

    it('should pause and resume monitoring', () => {
      const mockRead = jest.fn().mockResolvedValue('');
      const monitor = new ClipboardMonitor({}, mockRead);
      
      monitor.start();
      expect(monitor.getState()).toBe('monitoring');
      
      monitor.pause();
      expect(monitor.getState()).toBe('paused');
      
      monitor.resume();
      expect(monitor.getState()).toBe('monitoring');
      
      monitor.stop();
    });
  });

  describe('Configuration', () => {
    it('should update configuration', () => {
      const monitor = new ClipboardMonitor();
      
      monitor.updateConfig({ pollingInterval: 1000 });
      expect(monitor.getConfig().pollingInterval).toBe(1000);
    });

    it('should restart monitoring after config update', () => {
      const mockRead = jest.fn().mockResolvedValue('');
      const monitor = new ClipboardMonitor({}, mockRead);
      
      monitor.start();
      monitor.updateConfig({ pollingInterval: 1000 });
      
      expect(monitor.getState()).toBe('monitoring');
      monitor.stop();
    });
  });

  describe('Listeners', () => {
    it('should add and remove listeners', () => {
      const monitor = new ClipboardMonitor();
      const listener = jest.fn();
      
      monitor.onChange(listener);
      monitor.removeListener(listener);
      
      // No error means success
      expect(true).toBe(true);
    });

    it('does not emit synthetic changes while clipboard text is unchanged', async () => {
      const mockRead = jest.fn().mockResolvedValue('single copy text');
      const monitor = new ClipboardMonitor(
        { pollingInterval: 10, debounceDelay: 0 },
        mockRead
      );
      const listener = jest.fn();

      monitor.onChange(listener);
      monitor.start();
      await new Promise((resolve) => setTimeout(resolve, 80));
      monitor.stop();

      expect(listener).not.toHaveBeenCalled();
    });

    it('uses sequence changes to detect two real copies of identical text', async () => {
      let sequence = 1;
      const mockRead = jest.fn().mockResolvedValue('same copied text');
      const monitor = new ClipboardMonitor(
        { pollingInterval: 50, debounceDelay: 0 },
        mockRead,
        undefined,
        () => sequence
      );
      const listener = jest.fn();

      monitor.onChange(listener);
      monitor.start();
      await new Promise((resolve) => setTimeout(resolve, 20));

      sequence = 2;
      await new Promise((resolve) => setTimeout(resolve, 70));
      sequence = 3;
      await new Promise((resolve) => setTimeout(resolve, 70));
      monitor.stop();

      expect(listener).toHaveBeenCalledTimes(2);
    });
  });

  describe('Read/Write', () => {
    it('should write text to clipboard', async () => {
      const mockRead = jest.fn().mockResolvedValue('');
      const mockWrite = jest.fn().mockResolvedValue(undefined);
      const monitor = new ClipboardMonitor({}, mockRead, mockWrite);
      
      await monitor.write('Hello World');
      
      expect(mockWrite).toHaveBeenCalledWith('Hello World');
    });

    it('should handle write errors', async () => {
      const mockRead = jest.fn().mockResolvedValue('');
      const mockWrite = jest.fn().mockRejectedValue(new Error('Write failed'));
      const monitor = new ClipboardMonitor({}, mockRead, mockWrite);
      
      await expect(monitor.write('Test')).rejects.toThrow(ClipboardError);
    });
  });
});

describe('ClipboardUtils', () => {
  describe('isValidTextForProcessing', () => {
    it('should return false for empty text', () => {
      expect(isValidTextForProcessing('')).toBe(false);
      expect(isValidTextForProcessing(undefined)).toBe(false);
    });

    it('should return false for short text', () => {
      expect(isValidTextForProcessing('Hi', 3)).toBe(false);
    });

    it('should return true for valid text', () => {
      expect(isValidTextForProcessing('Hello World', 3, 1000)).toBe(true);
    });

    it('should return false for text exceeding max length', () => {
      const longText = 'a'.repeat(100);
      expect(isValidTextForProcessing(longText, 3, 50)).toBe(false);
    });
  });

  describe('sanitizeClipboardText', () => {
    it('should remove null characters', () => {
      expect(sanitizeClipboardText('Hello\0World')).toBe('HelloWorld');
    });

    it('should normalize line endings', () => {
      expect(sanitizeClipboardText('Hello\r\nWorld')).toBe('Hello\nWorld');
      expect(sanitizeClipboardText('Hello\rWorld')).toBe('Hello\nWorld');
    });

    it('should remove control characters', () => {
      expect(sanitizeClipboardText('Hello\x01World')).toBe('HelloWorld');
    });

    it('should handle empty input', () => {
      expect(sanitizeClipboardText('')).toBe('');
    });
  });

  describe('areContentsEqual', () => {
    it('should return true for equal contents', () => {
      const content1 = createTextContent('Hello');
      const content2 = createTextContent('Hello');
      
      expect(areContentsEqual(content1, content2)).toBe(true);
    });

    it('should return false for different contents', () => {
      const content1 = createTextContent('Hello');
      const content2 = createTextContent('World');
      
      expect(areContentsEqual(content1, content2)).toBe(false);
    });

    it('should handle undefined contents', () => {
      expect(areContentsEqual(undefined, undefined)).toBe(true);
      expect(areContentsEqual(createTextContent('Hello'), undefined)).toBe(false);
    });
  });

  describe('createTextContent', () => {
    it('should create text content', () => {
      const content = createTextContent('Hello World');
      
      expect(content.type).toBe('text');
      expect(content.text).toBe('Hello World');
      expect(content.timestamp).toBeGreaterThan(0);
    });
  });

  describe('calculateTextHash', () => {
    it('should return same hash for same text', () => {
      const hash1 = calculateTextHash('Hello');
      const hash2 = calculateTextHash('Hello');
      
      expect(hash1).toBe(hash2);
    });

    it('should return different hash for different text', () => {
      const hash1 = calculateTextHash('Hello');
      const hash2 = calculateTextHash('World');
      
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('extractTextFromHtml', () => {
    it('should extract text from HTML', () => {
      const html = '<p>Hello <strong>World</strong></p>';
      expect(extractTextFromHtml(html)).toBe('Hello World');
    });

    it('should remove script tags', () => {
      const html = '<p>Hello</p><script>alert("test")</script>';
      expect(extractTextFromHtml(html)).toBe('Hello');
    });

    it('should decode HTML entities', () => {
      const html = '&lt;Hello&gt; &amp; World';
      expect(extractTextFromHtml(html)).toBe('<Hello> & World');
    });
  });

  describe('debounce', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    it('should debounce function calls', () => {
      const func = jest.fn();
      const debouncedFunc = debounce(func, 100);
      
      debouncedFunc();
      debouncedFunc();
      debouncedFunc();
      
      expect(func).not.toHaveBeenCalled();
      
      jest.advanceTimersByTime(100);
      
      expect(func).toHaveBeenCalledTimes(1);
    });

    afterEach(() => {
      jest.useRealTimers();
    });
  });

  describe('throttle', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should throttle function calls', () => {
      const func = jest.fn();
      const throttledFunc = throttle(func, 100);
      
      // First call should execute
      throttledFunc();
      expect(func).toHaveBeenCalledTimes(1);
      
      // Additional calls within throttle window should be ignored
      throttledFunc();
      throttledFunc();
      expect(func).toHaveBeenCalledTimes(1);
      
      // After throttle window, next call should execute
      jest.advanceTimersByTime(100);
      throttledFunc();
      expect(func).toHaveBeenCalledTimes(2);
    });
  });
});
