/**
 * Infrastructure tests to verify setup
 */

import { logger } from '../utils/logger';
import { taskQueue } from '../utils/taskQueue';

describe('Infrastructure', () => {
  test('TypeScript compilation works', () => {
    expect(true).toBe(true); // Basic test to verify Jest works
  });

  test('Environment is configured', () => {
    expect(process.env.NODE_ENV).toBeDefined();
  });

  test('Logger module can be imported', () => {
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
  });

  test('Task queue module can be imported', () => {
    expect(taskQueue).toBeDefined();
    expect(typeof taskQueue.isReady).toBe('function');
    expect(taskQueue.isReady()).toBe(true);
  });
});

