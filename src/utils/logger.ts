/**
 * Basic logging utility
 * Provides structured logging functionality with file output
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  DEBUG = 'debug'
}

class Logger {
  private logLevel: LogLevel;
  private logFile: string | null = null;
  private logStream: fs.WriteStream | null = null;

  constructor(logLevel: LogLevel = LogLevel.INFO) {
    this.logLevel = logLevel;
    this.initializeLogFile();
  }

  private initializeLogFile(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    try {
      const dataDir = process.env.TORA_DATA_DIR || path.join(os.homedir(), '.tora-text');
      const logDir = path.join(dataDir, 'logs');
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }

      const logFileName = `toratext-${new Date().toISOString().split('T')[0]}.log`;
      this.logFile = path.join(logDir, logFileName);
      this.logStream = fs.createWriteStream(this.logFile, { flags: 'a' });
    } catch (error) {
      console.error('Failed to initialize log file:', error);
    }
  }

  private shouldLog(level: LogLevel): boolean {
    const levels = [LogLevel.ERROR, LogLevel.WARN, LogLevel.INFO, LogLevel.DEBUG];
    const currentIndex = levels.indexOf(this.logLevel);
    const messageIndex = levels.indexOf(level);
    return messageIndex <= currentIndex;
  }

  private formatMessage(level: LogLevel, message: string, ...args: unknown[]): string {
    const timestamp = new Date().toISOString();
    const formattedArgs = args.length > 0 ? ` ${JSON.stringify(args)}` : '';
    return `[${timestamp}] [${level.toUpperCase()}] ${message}${formattedArgs}\n`;
  }

  private writeToFile(level: LogLevel, message: string, ...args: unknown[]): void {
    if (this.logStream && this.shouldLog(level)) {
      const formatted = this.formatMessage(level, message, ...args);
      this.logStream.write(formatted, (err) => {
        if (err) {
          console.error('Failed to write to log file:', err);
        }
      });
    }
  }

  error(message: string, ...args: unknown[]): void {
    if (this.shouldLog(LogLevel.ERROR)) {
      const formatted = this.formatMessage(LogLevel.ERROR, message, ...args);
      console.error(formatted.trim());
      this.writeToFile(LogLevel.ERROR, message, ...args);
    }
  }

  warn(message: string, ...args: unknown[]): void {
    if (this.shouldLog(LogLevel.WARN)) {
      const formatted = this.formatMessage(LogLevel.WARN, message, ...args);
      console.warn(formatted.trim());
      this.writeToFile(LogLevel.WARN, message, ...args);
    }
  }

  info(message: string, ...args: unknown[]): void {
    if (this.shouldLog(LogLevel.INFO)) {
      const formatted = this.formatMessage(LogLevel.INFO, message, ...args);
      console.info(formatted.trim());
      this.writeToFile(LogLevel.INFO, message, ...args);
    }
  }

  debug(message: string, ...args: unknown[]): void {
    if (this.shouldLog(LogLevel.DEBUG)) {
      const formatted = this.formatMessage(LogLevel.DEBUG, message, ...args);
      console.debug(formatted.trim());
      this.writeToFile(LogLevel.DEBUG, message, ...args);
    }
  }

  setLevel(level: LogLevel): void {
    this.logLevel = level;
  }

  getLogFile(): string | null {
    return this.logFile;
  }
}

// Export singleton instance
export const logger = new Logger(
  (process.env.LOG_LEVEL as LogLevel) || LogLevel.INFO
);









