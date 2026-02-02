/**
 * Logging utility using Winston
 */

import winston from 'winston';
import path from 'path';
import { config } from '../config/index.js';

const { combine, timestamp, printf, colorize, errors } = winston.format;

// Custom format for console output
const consoleFormat = printf(({ level, message, timestamp, stack }) => {
  const ts = timestamp.slice(11, 19); // Just time HH:MM:SS
  if (stack) {
    return `${ts} ${level}: ${message}\n${stack}`;
  }
  return `${ts} ${level}: ${message}`;
});

// Custom format for file output
const fileFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : '';
  if (stack) {
    return `${timestamp} [${level.toUpperCase()}]: ${message} ${metaStr}\n${stack}`;
  }
  return `${timestamp} [${level.toUpperCase()}]: ${message} ${metaStr}`;
});

// Create the logger
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: combine(
    errors({ stack: true }),
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' })
  ),
  transports: [
    // Console transport with colors
    new winston.transports.Console({
      format: combine(
        colorize({ all: true }),
        consoleFormat
      ),
    }),
    // File transport for errors
    new winston.transports.File({
      filename: path.join(config.paths.output, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    // File transport for all logs
    new winston.transports.File({
      filename: path.join(config.paths.output, 'combined.log'),
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
  ],
});

// Helper functions for structured logging
export function logPipelineStart(storyId: string): void {
  logger.info(`Pipeline started for story: ${storyId}`);
}

export function logPipelineStep(storyId: string, step: string, status: 'start' | 'complete' | 'error', details?: string): void {
  const message = `[${storyId}] ${step}: ${status}${details ? ` - ${details}` : ''}`;
  if (status === 'error') {
    logger.error(message);
  } else {
    logger.info(message);
  }
}

export function logPipelineComplete(storyId: string, duration: number): void {
  logger.info(`Pipeline completed for ${storyId} in ${duration}s`);
}

export default logger;
