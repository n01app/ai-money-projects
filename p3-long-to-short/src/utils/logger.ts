import winston from 'winston';
import chalk from 'chalk';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const customFormat = winston.format.printf(({ level, message, timestamp, ...meta }) => {
  const colorMap: Record<string, (text: string) => string> = {
    error: chalk.red,
    warn: chalk.yellow,
    info: chalk.blue,
    debug: chalk.gray,
  };

  const colorFn = colorMap[level] || chalk.white;
  const levelStr = colorFn(`[${level.toUpperCase()}]`);
  const timeStr = chalk.gray(timestamp);
  const metaStr = Object.keys(meta).length ? chalk.gray(JSON.stringify(meta)) : '';

  return `${timeStr} ${levelStr} ${message} ${metaStr}`;
});

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true })
  ),
  transports: [
    new winston.transports.Console({
      format: customFormat,
    }),
    new winston.transports.File({
      filename: path.join(__dirname, '../../logs/error.log'),
      level: 'error',
      format: winston.format.json(),
    }),
    new winston.transports.File({
      filename: path.join(__dirname, '../../logs/combined.log'),
      format: winston.format.json(),
    }),
  ],
});

// Progress logging helpers
export function logProgress(step: string, current: number, total: number): void {
  const percentage = Math.round((current / total) * 100);
  const bar = '█'.repeat(Math.floor(percentage / 5)) + '░'.repeat(20 - Math.floor(percentage / 5));
  logger.info(`${step}: [${bar}] ${percentage}% (${current}/${total})`);
}

export function logStep(step: string, message: string): void {
  logger.info(`${chalk.cyan('→')} ${chalk.bold(step)}: ${message}`);
}

export function logSuccess(message: string): void {
  logger.info(`${chalk.green('✓')} ${message}`);
}

export function logError(message: string, error?: Error): void {
  logger.error(`${chalk.red('✗')} ${message}`, error ? { error: error.message } : {});
}
