import fs from 'fs';
import path from 'path';

type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

class Logger {
  private logDir: string;
  private logFile: string;
  private isDevelopment: boolean;
  private route: string;
  private method: string;

  constructor(route: string = 'unknown', method: string = 'unknown') {
    this.logDir = path.join(process.cwd(), 'logs');
    this.isDevelopment = process.env.NODE_ENV !== 'production';
    this.route = route;
    this.method = method;

    // Ensure logs directory exists
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }

    this.logFile = this.getMonthlyLogFile();
  }

  private getMonthlyLogFile(): string {
    const date = new Date().toLocaleDateString('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit'
    });

    // Extract year and month (format: MM/DD/YYYY -> YYYY-MM)
    const [month, _, year] = date.split('/');
    const yearMonth = `${year}-${month}`;

    return path.join(this.logDir, `app-${yearMonth}.log`);
  }

  private getTimestamp(): string {
    return new Date().toLocaleString('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).replace(/(\d+)\/(\d+)\/(\d+),/, '$3-$1-$2') + ' EST';
  }

  private formatMessage(level: LogLevel, message: string): string {
    const timestamp = this.getTimestamp();
    return `[${timestamp}] ${level}::${this.route}::${this.method} ${message}`;
  }

  private writeLog(level: LogLevel, message: string, data?: any): void {
    // Check if we need to rotate to a new monthly file
    const currentLogFile = this.getMonthlyLogFile();
    if (currentLogFile !== this.logFile) {
      this.logFile = currentLogFile;
    }

    const formattedMessage = this.formatMessage(level, message);
    const logEntry = data
      ? `${formattedMessage}\n${JSON.stringify(data, null, 2)}\n`
      : `${formattedMessage}\n`;

    // Write to file
    try {
      fs.appendFileSync(this.logFile, logEntry);
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }

    // Also output to console in development
    if (this.isDevelopment) {
      const consoleMessage = data
        ? `${formattedMessage}\n${JSON.stringify(data, null, 2)}`
        : formattedMessage;

      switch (level) {
        case 'ERROR':
          console.error(consoleMessage);
          break;
        case 'WARN':
          console.warn(consoleMessage);
          break;
        case 'DEBUG':
          console.debug(consoleMessage);
          break;
        default:
          console.log(consoleMessage);
      }
    }
  }

  info(message: string, data?: any): void {
    this.writeLog('INFO', message, data);
  }

  warn(message: string, data?: any): void {
    this.writeLog('WARN', message, data);
  }

  error(message: string, data?: any): void {
    this.writeLog('ERROR', message, data);
  }

  debug(message: string, data?: any): void {
    this.writeLog('DEBUG', message, data);
  }
}

export function createLogger(route: string, method: string): Logger {
  return new Logger(route, method);
}

export const logger = new Logger();