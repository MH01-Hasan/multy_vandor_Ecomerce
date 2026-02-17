const jwt = require('jsonwebtoken');
const { promisify } = require('util');
const User = require('../models/User');
const { AppError, catchAsync } = require('./errorMiddleware');
const { securityLogger } = require('./loggerMiddleware');

// Generate JWT token
const generateToken = (userId, role) => {
  return jwt.sign(
    { userId, role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE }
  );
};

// Generate refresh token
const generateRefreshToken = (userId) => {
  return jwt.sign(
    { userId },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRE }
  );
};

// Verify token
const verifyToken = async (token) => {
  return await promisify(jwt.verify)(token, process.env.JWT_SECRET);
};

// Verify refresh token
const verifyRefreshToken = async (token) => {
  return await promisify(jwt.verify)(token, process.env.JWT_REFRESH_SECRET);
};

// Protect routes - require authentication
const protect = catchAsync(async (req, res, next) => {
  let token;

  // 1) Get token from header
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }
  // 2) Get token from cookies
  else if (req.cookies?.token) {
    token = req.cookies.token;
  }

  if (!token) {
    securityLogger('auth_failed', { reason: 'no_token', ip: req.ip });
    return next(new AppError('You are not logged in! Please log in to get access.', 401));
  }

  // 3) Verify token
  const decoded = await verifyToken(token);

  // 4) Check if user still exists
  const user = await User.findById(decoded.userId);
  if (!user) {
    securityLogger('auth_failed', { reason: 'user_not_found', userId: decoded.userId });
    return next(new AppError('The user belonging to this token no longer exists.', 401));
  }

  // 5) Check if user changed password after token was issued
  if (user.changedPasswordAfter(decoded.iat)) {
    securityLogger('auth_failed', { reason: 'password_changed', userId: user._id });
    return next(new AppError('User recently changed password! Please log in again.', 401));
  }

  // 6) Check if user is active
  if (!user.isActive) {
    securityLogger('auth_failed', { reason: 'account_inactive', userId: user._id });
    return next(new AppError('Your account has been deactivated. Please contact support.', 403));
  }

  // Grant access to protected route
  req.user = user;
  next();
});

// Check if user is logged in (optional)
const optionalAuth = catchAsync(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies?.token) {
    token = req.cookies.token;
  }

  if (token) {
    try {
      const decoded = await verifyToken(token);
      const user = await User.findById(decoded.userId);
      
      if (user && user.isActive && !user.changedPasswordAfter(decoded.iat)) {
        req.user = user;
      }
    } catch (error) {
      // Token is invalid, but we don't throw error
      console.log('Optional auth token invalid:', error.message);
    }
  }

  next();
});

// Restrict to certain roles
const restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      securityLogger('unauthorized_access', {
        userId: req.user._id,
        role: req.user.role,
        requiredRoles: roles,
        path: req.path
      });
      return next(
        new AppError('You do not have permission to perform this action', 403)
      );
    }
    next();
  };
};

// Check ownership (user owns resource or is admin)
const checkOwnership = (modelName) => {
  return catchAsync(async (req, res, next) => {
    const model = require(`../models/${modelName}`);
    const resource = await model.findById(req.params.id);

    if (!resource) {
      return next(new AppError('Resource not found', 404));
    }

    // Admin can access anything
    if (req.user.role === 'admin') {
      req.resource = resource;
      return next();
    }

    // Check if user owns the resource
    let isOwner = false;
    
    if (modelName === 'User') {
      isOwner = resource._id.toString() === req.user._id.toString();
    } else if (resource.user) {
      isOwner = resource.user.toString() === req.user._id.toString();
    } else if (resource.vendor) {
      isOwner = resource.vendor.toString() === req.user._id.toString();
    }

    if (!isOwner) {
      securityLogger('ownership_violation', {
        userId: req.user._id,
        resourceId: req.params.id,
        model: modelName
      });
      return next(new AppError('You do not own this resource', 403));
    }

    req.resource = resource;
    next();
  });
};

// Rate limiting for specific routes
const createRateLimiter = (windowMs, max) => {
  return catchAsync(async (req, res, next) => {
    const key = `rate_limit:${req.ip}:${req.path}`;
    const now = Date.now();
    
    // Simple in-memory rate limiting (for production, use Redis)
    if (!req.app.locals.rateLimit) {
      req.app.locals.rateLimit = {};
    }
    
    if (!req.app.locals.rateLimit[key]) {
      req.app.locals.rateLimit[key] = [];
    }
    
    // Remove old requests
    req.app.locals.rateLimit[key] = req.app.locals.rateLimit[key].filter(
      timestamp => now - timestamp < windowMs
    );
    
    // Check if limit exceeded
    if (req.app.locals.rateLimit[key].length >= max) {
      securityLogger('rate_limit_exceeded', {
        ip: req.ip,
        path: req.path,
        count: req.app.locals.rateLimit[key].length
      });
      return next(new AppError('Too many requests, please try again later.', 429));
    }
    
    // Add current request
    req.app.locals.rateLimit[key].push(now);
    next();
  });
};

// CSRF protection middleware
const csrfProtection = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }

  const csrfToken = req.headers['x-csrf-token'] || req.body._csrf;
  
  if (!csrfToken || csrfToken !== req.session.csrfToken) {
    securityLogger('csrf_attempt', { ip: req.ip, method: req.method, path: req.path });
    return next(new AppError('Invalid CSRF token', 403));
  }
  
  next();
};

// Generate CSRF token
const generateCsrfToken = (req, res, next) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = require('crypto').randomBytes(32).toString('hex');
  }
  
  res.locals.csrfToken = req.session.csrfToken;
  next();
};

// Check if user is vendor
const isVendor = (req, res, next) => {
  if (req.user.role !== 'vendor') {
    return next(new AppError('Only vendors can access this route', 403));
  }
  next();
};

// Check if user is admin
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return next(new AppError('Only administrators can access this route', 403));
  }
  next();
};

// Check if user is verified
const isVerified = (req, res, next) => {
  if (!req.user.isVerified) {
    return next(new AppError('Please verify your email address first', 403));
  }
  next();
};

module.exports = {
  generateToken,
  generateRefreshToken,
  verifyToken,
  verifyRefreshToken,
  protect,
  optionalAuth,
  restrictTo,
  checkOwnership,
  createRateLimiter,
  csrfProtection,
  generateCsrfToken,
  isVendor,
  isAdmin,
  isVerified
};