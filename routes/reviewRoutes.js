const express = require('express');
const router = express.Router();
const {
  getProductReviews,
  getReview,
  createReview,
  updateReview,
  deleteReview,
  markHelpful,
  markNotHelpful,
  reportReview,
  getMyReviews,
  getVendorReviews,
  addVendorResponse,
  updateVendorResponse,
  deleteVendorResponse,
  getAllReviews,
  moderateReview,
  getReviewStats,
  getProductReviewSummary
} = require('../controllers/reviewController');
const { protect, restrictTo } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');

// Validation middleware
const reviewValidation = {
  create: (req, res, next) => {
    const { rating, productId } = req.body;
    
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: 'Rating is required and must be between 1 and 5'
      });
    }
    
    if (!productId) {
      return res.status(400).json({
        success: false,
        message: 'Product ID is required'
      });
    }
    
    next();
  },
  
  moderate: (req, res, next) => {
    const { status } = req.body;
    
    if (!status || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Valid status (approved or rejected) is required'
      });
    }
    
    next();
  },
  
  vendorResponse: (req, res, next) => {
    const { comment } = req.body;
    
    if (!comment || comment.trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Response comment is required and must be at least 10 characters'
      });
    }
    
    next();
  }
};

// ============================================
// PUBLIC ROUTES
// ============================================

// Get reviews for a product
router.get('/products/:productId/reviews', getProductReviews);

// Get product review summary
router.get('/products/:productId/reviews/summary', getProductReviewSummary);

// Get single review
router.get('/:id', getReview);

// ============================================
// PROTECTED ROUTES
// ============================================

// All routes below require authentication
router.use(protect);

// User review routes
router.post('/orders/:orderId/reviews', 
  restrictTo('user'),
  reviewValidation.create,
  validateRequest,
  createReview
);

router.get('/users/me/reviews', 
  restrictTo('user'),
  getMyReviews
);

// Vendor review routes
router.get('/vendors/me/reviews', 
  restrictTo('vendor'),
  getVendorReviews
);

// Review interaction routes
router.post('/:id/helpful', markHelpful);
router.post('/:id/not-helpful', markNotHelpful);
router.post('/:id/report', reportReview);

// Vendor response routes
router.post('/:id/vendor-response',
  restrictTo('vendor'),
  reviewValidation.vendorResponse,
  validateRequest,
  addVendorResponse
);

router.put('/:id/vendor-response',
  restrictTo('vendor'),
  reviewValidation.vendorResponse,
  validateRequest,
  updateVendorResponse
);

router.delete('/:id/vendor-response',
  restrictTo('vendor', 'admin'),
  deleteVendorResponse
);

// Review management routes
router.put('/:id',
  updateReview
);

router.delete('/:id',
  deleteReview
);

// ============================================
// ADMIN ROUTES
// ============================================

router.get('/',
  restrictTo('admin'),
  getAllReviews
);

router.put('/:id/moderate',
  restrictTo('admin'),
  reviewValidation.moderate,
  validateRequest,
  moderateReview
);

router.get('/stats/overview',
  restrictTo('admin'),
  getReviewStats
);

module.exports = router;