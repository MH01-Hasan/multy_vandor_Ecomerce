const { body, param, query, validationResult } = require('express-validator');
const { AppError } = require('./errorMiddleware');
const mongoose = require('mongoose');

// Validate request
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    const errorMessages = errors.array().map(error => `${error.param}: ${error.msg}`);
    return next(new AppError(`Validation failed: ${errorMessages.join(', ')}`, 400));
  }
  
  next();
};

// Check if value is a valid MongoDB ObjectId
const isValidObjectId = (value) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new Error('Invalid ID format');
  }
  return true;
};

// User validation rules
const userValidationRules = {
  register: [
    body('name')
      .trim()
      .notEmpty().withMessage('Name is required')
      .isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
    
    body('email')
      .trim()
      .notEmpty().withMessage('Email is required')
      .isEmail().withMessage('Please provide a valid email')
      .normalizeEmail(),
    
    body('password')
      .notEmpty().withMessage('Password is required')
      .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
      .matches(/^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[a-zA-Z]).{8,}$/)
      .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number'),
    
    body('phone')
      .optional()
      .trim()
      .matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid phone number'),
    
    body('address')
      .optional()
      .trim()
      .isLength({ max: 500 }).withMessage('Address cannot exceed 500 characters')
  ],
  
  login: [
    body('email')
      .trim()
      .notEmpty().withMessage('Email is required')
      .isEmail().withMessage('Please provide a valid email'),
    
    body('password')
      .notEmpty().withMessage('Password is required')
  ],
  
  updateProfile: [
    body('name')
      .optional()
      .trim()
      .isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
    
    body('phone')
      .optional()
      .trim()
      .matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid phone number'),
    
    body('address')
      .optional()
      .trim()
      .isLength({ max: 500 }).withMessage('Address cannot exceed 500 characters'),
    
    body('avatar')
      .optional()
      .isURL().withMessage('Please provide a valid URL for avatar')
  ],
  
  changePassword: [
    body('currentPassword')
      .notEmpty().withMessage('Current password is required'),
    
    body('newPassword')
      .notEmpty().withMessage('New password is required')
      .isLength({ min: 8 }).withMessage('New password must be at least 8 characters')
      .matches(/^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[a-zA-Z]).{8,}$/)
      .withMessage('New password must contain at least one uppercase letter, one lowercase letter, and one number')
      .custom((value, { req }) => {
        if (value === req.body.currentPassword) {
          throw new Error('New password must be different from current password');
        }
        return true;
      }),
    
    body('confirmPassword')
      .notEmpty().withMessage('Please confirm your new password')
      .custom((value, { req }) => {
        if (value !== req.body.newPassword) {
          throw new Error('Passwords do not match');
        }
        return true;
      })
  ],
  
  resetPassword: [
    body('password')
      .notEmpty().withMessage('Password is required')
      .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
      .matches(/^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[a-zA-Z]).{8,}$/)
      .withMessage('Password must contain at least one uppercase letter, one lowercase letter, and one number'),
    
    body('confirmPassword')
      .notEmpty().withMessage('Please confirm your password')
      .custom((value, { req }) => {
        if (value !== req.body.password) {
          throw new Error('Passwords do not match');
        }
        return true;
      })
  ]
};

// Product validation rules
const productValidationRules = {
  create: [
    body('name')
      .trim()
      .notEmpty().withMessage('Product name is required')
      .isLength({ min: 3, max: 200 }).withMessage('Product name must be between 3 and 200 characters'),
    
    body('description')
      .trim()
      .notEmpty().withMessage('Product description is required')
      .isLength({ min: 10, max: 5000 }).withMessage('Description must be between 10 and 5000 characters'),
    
    body('price')
      .notEmpty().withMessage('Price is required')
      .isFloat({ min: 0.01 }).withMessage('Price must be greater than 0')
      .custom(value => {
        if (value > 1000000) {
          throw new Error('Price cannot exceed 1,000,000');
        }
        return true;
      }),
    
    body('category')
      .notEmpty().withMessage('Category is required')
      .custom(isValidObjectId),
    
    body('stock')
      .notEmpty().withMessage('Stock quantity is required')
      .isInt({ min: 0 }).withMessage('Stock must be 0 or greater'),
    
    body('images')
      .optional()
      .isArray().withMessage('Images must be an array')
      .custom((images) => {
        if (images && images.length > 10) {
          throw new Error('Cannot upload more than 10 images');
        }
        return true;
      }),
    
    body('attributes')
      .optional()
      .isObject().withMessage('Attributes must be an object'),
    
    body('tags')
      .optional()
      .isArray().withMessage('Tags must be an array')
      .custom((tags) => {
        if (tags && tags.length > 20) {
          throw new Error('Cannot add more than 20 tags');
        }
        return true;
      }),
    
    body('sku')
      .optional()
      .trim()
      .isLength({ max: 100 }).withMessage('SKU cannot exceed 100 characters'),
    
    body('weight')
      .optional()
      .isFloat({ min: 0 }).withMessage('Weight must be 0 or greater'),
    
    body('dimensions')
      .optional()
      .isObject().withMessage('Dimensions must be an object')
  ],
  
  update: [
    body('name')
      .optional()
      .trim()
      .isLength({ min: 3, max: 200 }).withMessage('Product name must be between 3 and 200 characters'),
    
    body('description')
      .optional()
      .trim()
      .isLength({ min: 10, max: 5000 }).withMessage('Description must be between 10 and 5000 characters'),
    
    body('price')
      .optional()
      .isFloat({ min: 0.01 }).withMessage('Price must be greater than 0')
      .custom(value => {
        if (value > 1000000) {
          throw new Error('Price cannot exceed 1,000,000');
        }
        return true;
      }),
    
    body('category')
      .optional()
      .custom(isValidObjectId),
    
    body('stock')
      .optional()
      .isInt({ min: 0 }).withMessage('Stock must be 0 or greater'),
    
    body('status')
      .optional()
      .isIn(['draft', 'published', 'out_of_stock', 'discontinued']).withMessage('Invalid status')
  ]
};

// Category validation rules
const categoryValidationRules = {
  create: [
    body('name')
      .trim()
      .notEmpty().withMessage('Category name is required')
      .isLength({ min: 2, max: 100 }).withMessage('Category name must be between 2 and 100 characters'),
    
    body('description')
      .optional()
      .trim()
      .isLength({ max: 1000 }).withMessage('Description cannot exceed 1000 characters'),
    
    body('parent')
      .optional()
      .custom(isValidObjectId),
    
    body('image')
      .optional()
      .isURL().withMessage('Please provide a valid URL for image'),
    
    body('status')
      .optional()
      .isIn(['active', 'inactive']).withMessage('Status must be either active or inactive')
  ]
};

// Order validation rules
const orderValidationRules = {
  create: [
    body('items')
      .notEmpty().withMessage('Order items are required')
      .isArray({ min: 1 }).withMessage('Order must contain at least one item')
      .custom((items) => {
        for (const item of items) {
          if (!item.product || !mongoose.Types.ObjectId.isValid(item.product)) {
            throw new Error('Each item must have a valid product ID');
          }
          if (!item.quantity || item.quantity < 1) {
            throw new Error('Each item must have a quantity of at least 1');
          }
        }
        return true;
      }),
    
    body('shippingAddress')
      .notEmpty().withMessage('Shipping address is required')
      .isObject().withMessage('Shipping address must be an object'),
    
    body('billingAddress')
      .optional()
      .isObject().withMessage('Billing address must be an object'),
    
    body('paymentMethod')
      .notEmpty().withMessage('Payment method is required')
      .isIn(['cash_on_delivery', 'card', 'paypal', 'stripe', 'razorpay', 'sslcommerz']).withMessage('Invalid payment method'),
    
    body('shippingMethod')
      .optional()
      .isIn(['standard', 'express', 'overnight']).withMessage('Invalid shipping method'),
    
    body('notes')
      .optional()
      .trim()
      .isLength({ max: 1000 }).withMessage('Notes cannot exceed 1000 characters')
  ],
  
  updateStatus: [
    body('status')
      .notEmpty().withMessage('Status is required')
      .isIn(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']).withMessage('Invalid status')
  ]
};

// Review validation rules
const reviewValidationRules = {
  create: [
    body('product')
      .notEmpty().withMessage('Product ID is required')
      .custom(isValidObjectId),
    
    body('rating')
      .notEmpty().withMessage('Rating is required')
      .isFloat({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
    
    body('comment')
      .optional()
      .trim()
      .isLength({ max: 2000 }).withMessage('Comment cannot exceed 2000 characters'),
    
    body('images')
      .optional()
      .isArray().withMessage('Images must be an array')
      .custom((images) => {
        if (images && images.length > 5) {
          throw new Error('Cannot upload more than 5 images');
        }
        return true;
      })
  ]
};

// Vendor validation rules
const vendorValidationRules = {
  register: [
    body('storeName')
      .trim()
      .notEmpty().withMessage('Store name is required')
      .isLength({ min: 3, max: 100 }).withMessage('Store name must be between 3 and 100 characters'),
    
    body('storeDescription')
      .optional()
      .trim()
      .isLength({ max: 2000 }).withMessage('Store description cannot exceed 2000 characters'),
    
    body('businessType')
      .notEmpty().withMessage('Business type is required')
      .isIn(['individual', 'company']).withMessage('Business type must be either individual or company'),
    
    body('taxNumber')
      .optional()
      .trim()
      .isLength({ max: 50 }).withMessage('Tax number cannot exceed 50 characters'),
    
    body('bankAccount')
      .optional()
      .isObject().withMessage('Bank account must be an object'),
    
    body('storeLogo')
      .optional()
      .isURL().withMessage('Please provide a valid URL for store logo'),
    
    body('storeBanner')
      .optional()
      .isURL().withMessage('Please provide a valid URL for store banner'),
    
    body('contactEmail')
      .optional()
      .isEmail().withMessage('Please provide a valid contact email'),
    
    body('contactPhone')
      .optional()
      .trim()
      .matches(/^[\+]?[1-9][\d]{0,15}$/).withMessage('Please provide a valid contact phone number'),
    
    body('address')
      .optional()
      .isObject().withMessage('Address must be an object')
  ]
};

// Payment validation rules
const paymentValidationRules = {
  create: [
    body('orderId')
      .notEmpty().withMessage('Order ID is required')
      .custom(isValidObjectId),
    
    body('paymentMethod')
      .notEmpty().withMessage('Payment method is required')
      .isIn(['cash_on_delivery', 'card', 'paypal', 'stripe', 'razorpay', 'sslcommerz']).withMessage('Invalid payment method'),
    
    body('paymentDetails')
      .optional()
      .isObject().withMessage('Payment details must be an object')
  ]
};

// Query validation rules
const queryValidationRules = {
  pagination: [
    query('page')
      .optional()
      .isInt({ min: 1 }).withMessage('Page must be a positive integer')
      .toInt(),
    
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100')
      .toInt(),
    
    query('sort')
      .optional()
      .trim()
      .matches(/^[a-zA-Z]+(:asc|:desc)?$/).withMessage('Invalid sort format'),
    
    query('search')
      .optional()
      .trim()
      .isLength({ max: 100 }).withMessage('Search query cannot exceed 100 characters')
  ],
  
  filter: [
    query('category')
      .optional()
      .custom(isValidObjectId),
    
    query('minPrice')
      .optional()
      .isFloat({ min: 0 }).withMessage('Minimum price must be 0 or greater')
      .toFloat(),
    
    query('maxPrice')
      .optional()
      .isFloat({ min: 0 }).withMessage('Maximum price must be 0 or greater')
      .toFloat(),
    
    query('rating')
      .optional()
      .isFloat({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5')
      .toFloat(),
    
    query('status')
      .optional()
      .isIn(['active', 'inactive', 'draft', 'published', 'out_of_stock', 'discontinued']).withMessage('Invalid status'),
    
    query('vendor')
      .optional()
      .custom(isValidObjectId)
  ]
};

// Param validation rules
const paramValidationRules = {
  id: [
    param('id')
      .notEmpty().withMessage('ID is required')
      .custom(isValidObjectId)
  ]
};

module.exports = {
  validateRequest,
  isValidObjectId,
  userValidationRules,
  productValidationRules,
  categoryValidationRules,
  orderValidationRules,
  reviewValidationRules,
  vendorValidationRules,
  paymentValidationRules,
  queryValidationRules,
  paramValidationRules
};