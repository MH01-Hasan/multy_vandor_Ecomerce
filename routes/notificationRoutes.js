const express = require('express');
const router = express.Router();
const {
  getUserNotifications,
  getUnreadCount,
  getNotification,
  markAsRead,
  markAsUnread,
  markAllAsRead,
  deleteNotification,
  deleteAllRead,
  getNotificationStats,
  getNotificationsByType,
  createNotification,
  bulkCreateNotifications,
  sendOrderNotification,
  sendVendorNotification,
  subscribeToNotifications,
  updateNotificationPreferences,
  getAllNotifications,
  deleteOldNotifications
} = require('../controllers/notificationController');
const { protect, restrictTo } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');

// Validation middleware
const notificationValidation = {
  createNotification: (req, res, next) => {
    const { type, title, message } = req.body;
    if (!type || !title || !message) {
      return res.status(400).json({
        success: false,
        message: 'Type, title, and message are required'
      });
    }
    next();
  }
};

// All notification routes are protected
router.use(protect);

// ============================================
// USER NOTIFICATION ROUTES
// ============================================

// Get user notifications with pagination and filtering
router.get('/user', getUserNotifications);

// Get unread count (for notification badge)
router.get('/user/unread-count', getUnreadCount);

// Get notification by ID
router.get('/user/:id', getNotification);

// Mark notification as read
router.put('/user/:id/read', markAsRead);

// Mark notification as unread
router.put('/user/:id/unread', markAsUnread);

// Mark all notifications as read
router.put('/user/mark-all-read', markAllAsRead);

// Delete single notification
router.delete('/user/:id', deleteNotification);

// Delete all read notifications
router.delete('/user/cleanup/read', deleteAllRead);

// Get notification statistics
router.get('/user/stats', getNotificationStats);

// Get notifications by type
router.get('/user/type/:type', getNotificationsByType);

// Notification preferences
router.post('/user/subscribe', subscribeToNotifications);
router.put('/user/preferences', updateNotificationPreferences);

// ============================================
// ADMIN/VENDOR NOTIFICATION MANAGEMENT
// ============================================

// Create notification for user (Admin/Vendor only)
router.post('/',
  restrictTo('admin', 'vendor'),
  notificationValidation.createNotification,
  validateRequest,
  createNotification
);

// Bulk create notifications (Admin/Vendor only)
router.post('/bulk',
  restrictTo('admin', 'vendor'),
  notificationValidation.createNotification,
  validateRequest,
  bulkCreateNotifications
);

// Send order notification (Admin/Vendor only)
router.post('/order',
  restrictTo('admin', 'vendor'),
  sendOrderNotification
);

// Send vendor notification (Admin only)
router.post('/vendor',
  restrictTo('admin'),
  sendVendorNotification
);

// Get all notifications (Admin only - for monitoring)
router.get('/',
  restrictTo('admin'),
  getAllNotifications
);

// System cleanup - delete old notifications (Admin only)
router.delete('/cleanup/old',
  restrictTo('admin'),
  deleteOldNotifications
);

module.exports = router;