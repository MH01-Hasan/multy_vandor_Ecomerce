const express = require('express');
const router = express.Router();
const cartController = require('../controllers/cartController');
const { protect } = require('../middleware/authMiddleware');
const { cartValidationRules, validateRequest } = require('../middleware/validationMiddleware');

// All routes are protected
router.use(protect);

// Get cart
router.get('/', 
  cartController.getCart
);

// Get cart summary
router.get('/summary', 
  cartController.getCartSummary
);

// Validate cart
router.get('/validate', 
  cartController.validateCart
);

// Add item to cart
router.post('/items', 
  cartValidationRules.addToCart,
  validateRequest,
  cartController.addToCart
);

// Update cart item
router.put('/items/:itemId', 
  cartValidationRules.updateCartItem,
  validateRequest,
  cartController.updateCartItem
);

// Remove item from cart
router.delete('/items/:itemId', 
  cartController.removeFromCart
);

// Clear cart
router.delete('/', 
  cartController.clearCart
);

// Apply coupon
router.post('/coupon', 
  cartValidationRules.applyCoupon,
  validateRequest,
  cartController.applyCoupon
);

// Remove coupon
router.delete('/coupon', 
  cartController.removeCoupon
);

// Update shipping method
router.put('/shipping', 
  cartValidationRules.updateShipping,
  validateRequest,
  cartController.updateShipping
);

// Merge cart
router.post('/merge', 
  cartValidationRules.mergeCart,
  validateRequest,
  cartController.mergeCart
);

module.exports = router;