/**
 * Task queue initialization and management
 * Basic implementation for task queue system
 */

import { logger } from "./logger";

export interface Task {
  id: string;
  type: string;
  data: unknown;
  priority?: number;
}

class TaskQueue {
  private tasks: Task[] = [];
  private isInitialized = false;

  /**
   * Initialize the task queue
   */
  initialize(): void {
    if (this.isInitialized) {
      logger.warn("Task queue already initialized");
      return;
    }

    this.tasks = [];
    this.isInitialized = true;
    logger.info("Task queue initialized successfully");
  }

  /**
   * Check if task queue is initialized
   */
  isReady(): boolean {
    return this.isInitialized;
  }

  /**
   * Add a task to the queue
   */
  addTask(task: Task): void {
    if (!this.isInitialized) {
      throw new Error("Task queue not initialized. Call initialize() first.");
    }

    this.tasks.push(task);
    logger.debug(`Task added to queue: ${task.id}`, { type: task.type });
  }

  /**
   * Get all tasks
   */
  getTasks(): Task[] {
    return [...this.tasks];
  }

  /**
   * Get task count
   */
  getTaskCount(): number {
    return this.tasks.length;
  }

  /**
   * Clear all tasks
   */
  clear(): void {
    this.tasks = [];
    logger.info("Task queue cleared");
  }
}

// Export singleton instance
export const taskQueue = new TaskQueue();

// Auto-initialize on module load
taskQueue.initialize();
