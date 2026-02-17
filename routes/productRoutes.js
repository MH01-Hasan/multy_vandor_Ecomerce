const express = require('express');
const router = express.Router();
const productController = require('../controllers/productController');
const reviewController = require('../controllers/reviewController');
const { protect, restrictTo, optionalAuth } = require('../middleware/authMiddleware');
const { productValidationRules, validateRequest } = require('../middleware/validationMiddleware');
const { uploadMultiple, uploadSingle } = require('../config/cloudinary');

// Public routes
router.get('/', productController.getAllProducts);
router.get('/featured', productController.getFeaturedProducts);
router.get('/trending', productController.getTrendingProducts);
router.get('/search', productController.searchProducts);

router.get('/:id', productController.getProduct);
router.get('/slug/:slug', productController.getProductBySlug);
router.get('/:id/related', productController.getRelatedProducts);
router.get('/:id/reviews', productController.getProductReviews);
router.get('/vendor/:vendorId', productController.getVendorProducts);

// Protected routes
router.use(protect);

// Review routes
router.post('/:id/reviews', 
  restrictTo('user'), 
  reviewController.createReview
);

// Vendor routes
router.post('/',
  restrictTo('vendor'),
  uploadMultiple('images', 10),
  productValidationRules.create,
  validateRequest,
  productController.createProduct
);

router.put('/:id',
  restrictTo('vendor', 'admin'),
  uploadMultiple('images', 10),
  productValidationRules.update,
  validateRequest,
  productController.updateProduct
);

router.delete('/:id',
  restrictTo('vendor', 'admin'),
  productController.deleteProduct
);

// Product images routes
router.put('/:id/images',
  restrictTo('vendor', 'admin'),
  uploadMultiple('images', 10),
  productController.updateProductImages
);

router.delete('/:id/images/:imageId',
  restrictTo('vendor', 'admin'),
  productController.deleteProductImage
);

router.put('/:id/images/:imageId/primary',
  restrictTo('vendor', 'admin'),
  productController.setPrimaryImage
);

// Stock management
router.put('/:id/stock',
  restrictTo('vendor', 'admin'),
  productController.updateStock
);

// Status management
router.put('/:id/status',
  restrictTo('vendor', 'admin'),
  productController.updateStatus
);

module.exports = router;