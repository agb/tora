/**
 * Main entry point for the application
 */

import { logger } from "./utils/logger";
import { taskQueue } from "./utils/taskQueue";

function main(): void {
  logger.info("Application starting...");

  // Verify task queue is initialized
  if (!taskQueue.isReady()) {
    logger.error("Task queue not initialized");
    process.exit(1);
  }

  logger.info("Task queue status:", {
    ready: taskQueue.isReady(),
    taskCount: taskQueue.getTaskCount(),
  });
  logger.info("Application initialized successfully");
}

// Run main function
if (require.main === module) {
  main();
}

export { logger, taskQueue };
