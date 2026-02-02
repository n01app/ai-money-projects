import winston from 'winston';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOG_DIR = path.resolve(__dirname, '../../logs');

const customFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ level, message, timestamp, stack }) => {
    const levelEmoji = {
      error: '❌',
      warn: '⚠️',
      info: 'ℹ️',
      debug: '🔍',
    }[level] || '📝';
    
    const output = `${timestamp} ${levelEmoji} [${level.toUpperCase()}]: ${message}`;
    return stack ? `${output}\n${stack}` : output;
  })
);

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: customFormat,
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        customFormat
      ),
    }),
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'error.log'),
      level: 'error',
    }),
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'combined.log'),
    }),
  ],
});

export function logSection(title: string): void {
  const line = '═'.repeat(50);
  logger.info(`\n${line}\n  ${title}\n${line}`);
}

export function logStep(step: number, total: number, message: string): void {
  logger.info(`[${step}/${total}] ${message}`);
}

export function logSuccess(message: string): void {
  logger.info(`✅ ${message}`);
}

export function logError(message: string, error?: Error): void {
  if (error) {
    logger.error(`${message}: ${error.message}`, { stack: error.stack });
  } else {
    logger.error(message);
  }
}
