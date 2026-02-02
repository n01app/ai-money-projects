import winston from 'winston';
import path from 'path';
import { config } from '../config';

const logDir = path.join(config.directories.output, 'logs');

// Custom format for console output
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'HH:mm:ss' }),
  winston.format.colorize(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return `${timestamp} ${level}: ${message} ${metaStr}`;
  })
);

// Custom format for file output
const fileFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.json()
);

// Create logger instance
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  transports: [
    // Console transport
    new winston.transports.Console({
      format: consoleFormat,
    }),
    // File transport for errors
    new winston.transports.File({
      filename: path.join(logDir, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    // File transport for all logs
    new winston.transports.File({
      filename: path.join(logDir, 'combined.log'),
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
  ],
});

// Helper functions for structured logging
export function logCuration(action: string, data: Record<string, unknown>) {
  logger.info(`[Curator] ${action}`, { component: 'curator', ...data });
}

export function logDownload(action: string, data: Record<string, unknown>) {
  logger.info(`[Downloader] ${action}`, { component: 'downloader', ...data });
}

export function logProcessing(action: string, data: Record<string, unknown>) {
  logger.info(`[Processor] ${action}`, { component: 'processor', ...data });
}

export function logScheduler(action: string, data: Record<string, unknown>) {
  logger.info(`[Scheduler] ${action}`, { component: 'scheduler', ...data });
}

export function logError(component: string, error: Error, context?: Record<string, unknown>) {
  logger.error(`[${component}] ${error.message}`, {
    component,
    error: error.message,
    stack: error.stack,
    ...context,
  });
}
