const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { protect, optionalAuth, isVerified } = require('../middleware/authMiddleware');
const { userValidationRules, validateRequest } = require('../middleware/validationMiddleware');

// Public routes
router.post('/register', 
  userValidationRules.register, 
  validateRequest, 
  userController.register
);

router.post('/login', 
  userValidationRules.login, 
  validateRequest, 
  userController.login
);

router.post('/forgot-password', 
  userValidationRules.forgotPassword, 
  validateRequest, 
  userController.forgotPassword
);

router.put('/reset-password', 
  userValidationRules.resetPassword, 
  validateRequest, 
  userController.resetPassword
);

router.get('/verify-email', userController.verifyEmail);

// Protected routes
router.use(protect);

router.get('/me', userController.getMe);
router.put('/update-profile', 
  userValidationRules.updateProfile, 
  validateRequest, 
  userController.updateProfile
);

router.put('/change-password', 
  userValidationRules.changePassword, 
  validateRequest, 
  userController.changePassword
);

router.post('/resend-verification', userController.resendVerification);
router.get('/orders', userController.getUserOrders);
router.get('/reviews', userController.getUserReviews);

// Favorites routes
router.get('/favorites', userController.getFavorites);
router.post('/favorites/:productId', userController.addToFavorites);
router.delete('/favorites/:productId', userController.removeFromFavorites);

// Wishlist routes
router.get('/wishlist', userController.getWishlist);
router.post('/wishlist/:productId', userController.addToWishlist);
router.delete('/wishlist/:productId', userController.removeFromWishlist);

// Notifications routes
router.get('/notifications', userController.getNotifications);
router.put('/notifications/:id/read', userController.markNotificationRead);
router.put('/notifications/read-all', userController.markAllNotificationsRead);
router.delete('/notifications/:id', userController.deleteNotification);

// Preferences routes
router.put('/preferences', userController.updatePreferences);

// Account management
router.put('/deactivate', userController.deactivateAccount);

// Token refresh
router.post('/refresh-token', userController.refreshToken);

module.exports = router;