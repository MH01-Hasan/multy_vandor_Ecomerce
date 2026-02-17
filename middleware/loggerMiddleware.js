const winston = require('winston');
const { combine, timestamp, printf, colorize, json } = winston.format;
const path = require('path');

// Define log format
const logFormat = printf(({ level, message, timestamp, stack }) => {
  return `${timestamp} ${level}: ${stack || message}`;
});

// Create logs directory
const logsDir = path.join(__dirname, '../logs');

// Create logger instance
const logger = winston.createLogger({
  level: process.env.NODE_ENV === 'development' ? 'debug' : 'info',
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    process.env.NODE_ENV === 'production' ? json() : logFormat
  ),
  transports: [
    // Console transport
    new winston.transports.Console({
      format: combine(
        colorize(),
        logFormat
      )
    }),
    // File transport for all logs
    new winston.transports.File({
      filename: path.join(logsDir, 'combined.log'),
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    // File transport for errors only
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      maxsize: 5242880,
      maxFiles: 5,
    }),
    // File transport for HTTP requests
    new winston.transports.File({
      filename: path.join(logsDir, 'http.log'),
      maxsize: 5242880,
      maxFiles: 5,
    })
  ],
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log')
    })
  ],
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log')
    })
  ]
});

// Create a stream object for Morgan
logger.stream = {
  write: (message) => {
    logger.info(message.trim());
  }
};

// Request logger middleware
const requestLogger = (req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.http({
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      userId: req.user?._id || 'anonymous'
    });
  });
  
  next();
};

// Activity logger
const activityLogger = (action, data = {}) => {
  logger.info({
    type: 'activity',
    action,
    timestamp: new Date().toISOString(),
    ...data
  });
};

// Security logger
const securityLogger = (event, data = {}) => {
  logger.warn({
    type: 'security',
    event,
    timestamp: new Date().toISOString(),
    ...data
  });
};

// Performance logger
const performanceLogger = (operation, duration, data = {}) => {
  logger.debug({
    type: 'performance',
    operation,
    duration: `${duration}ms`,
    timestamp: new Date().toISOString(),
    ...data
  });
};

module.exports = {
  logger,
  requestLogger,
  activityLogger,
  securityLogger,
  performanceLogger
};