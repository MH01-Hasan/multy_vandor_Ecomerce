const Notification = require('../models/Notification');
const User = require('../models/User');
const asyncHandler = require('express-async-handler');

// @desc    Get user notifications
// @route   GET /api/notifications/user
// @access  Private
const getUserNotifications = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const {
    page = 1,
    limit = 20,
    read,
    type,
    priority,
    unreadOnly = false
  } = req.query;

  const options = {
    page: parseInt(page),
    limit: parseInt(limit),
    read: read ? read === 'true' : undefined,
    type,
    priority,
    unreadOnly: unreadOnly === 'true'
  };

  const result = await Notification.getUserNotifications(userId, options);

  res.json({
    success: true,
    data: result
  });
});

// @desc    Get unread count
// @route   GET /api/notifications/user/unread-count
// @access  Private
const getUnreadCount = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const unreadCount = await Notification.countDocuments({
    user: userId,
    read: false
  });

  res.json({
    success: true,
    data: { unreadCount }
  });
});

// @desc    Get notification by ID
// @route   GET /api/notifications/user/:id
// @access  Private
const getNotification = asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({
    _id: req.params.id,
    user: req.user._id
  });

  if (!notification) {
    res.status(404);
    throw new Error('Notification not found');
  }

  res.json({
    success: true,
    data: notification
  });
});

// @desc    Mark notification as read
// @route   PUT /api/notifications/user/:id/read
// @access  Private
const markAsRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({
    _id: req.params.id,
    user: req.user._id
  });

  if (!notification) {
    res.status(404);
    throw new Error('Notification not found');
  }

  await notification.markAsRead();

  res.json({
    success: true,
    message: 'Notification marked as read',
    data: notification
  });
});

// @desc    Mark notification as unread
// @route   PUT /api/notifications/user/:id/unread
// @access  Private
const markAsUnread = asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({
    _id: req.params.id,
    user: req.user._id
  });

  if (!notification) {
    res.status(404);
    throw new Error('Notification not found');
  }

  await notification.markAsUnread();

  res.json({
    success: true,
    message: 'Notification marked as unread',
    data: notification
  });
});

// @desc    Mark all notifications as read
// @route   PUT /api/notifications/user/mark-all-read
// @access  Private
const markAllAsRead = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const count = await Notification.markAllAsRead(userId);

  res.json({
    success: true,
    message: `Marked ${count} notifications as read`,
    data: { count }
  });
});

// @desc    Delete notification
// @route   DELETE /api/notifications/user/:id
// @access  Private
const deleteNotification = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id
  });

  if (!notification) {
    res.status(404);
    throw new Error('Notification not found');
  }

  res.json({
    success: true,
    message: 'Notification deleted successfully'
  });
});

// @desc    Delete all read notifications
// @route   DELETE /api/notifications/user/cleanup/read
// @access  Private
const deleteAllRead = asyncHandler(async (req, res) => {
  const result = await Notification.deleteMany({
    user: req.user._id,
    read: true
  });

  res.json({
    success: true,
    message: `Deleted ${result.deletedCount} read notifications`,
    data: { deletedCount: result.deletedCount }
  });
});

// @desc    Get notification statistics
// @route   GET /api/notifications/user/stats
// @access  Private
const getNotificationStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  
  const [total, unread, read] = await Promise.all([
    Notification.countDocuments({ user: userId }),
    Notification.countDocuments({ user: userId, read: false }),
    Notification.countDocuments({ user: userId, read: true })
  ]);

  // Group by type
  const typeStats = await Notification.aggregate([
    { $match: { user: userId } },
    { $group: { _id: '$type', count: { $sum: 1 } } },
    { $sort: { count: -1 } }
  ]);

  // Group by priority
  const priorityStats = await Notification.aggregate([
    { $match: { user: userId } },
    { $group: { _id: '$priority', count: { $sum: 1 } } },
    { $sort: { count: -1 } }
  ]);

  res.json({
    success: true,
    data: {
      total,
      unread,
      read,
      typeStats,
      priorityStats
    }
  });
});

// @desc    Get notifications by type
// @route   GET /api/notifications/user/type/:type
// @access  Private
const getNotificationsByType = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { type } = req.params;
  const { page = 1, limit = 20 } = req.query;

  const options = {
    page: parseInt(page),
    limit: parseInt(limit),
    type
  };

  const result = await Notification.getUserNotifications(userId, options);

  res.json({
    success: true,
    data: result
  });
});

// @desc    Create notification (Admin/Vendor only)
// @route   POST /api/notifications
// @access  Private/Admin/Vendor
const createNotification = asyncHandler(async (req, res) => {
  const { userId, type, title, message, data, priority, actionUrl, actionText } = req.body;

  // Validate required fields
  if (!userId || !type || !title || !message) {
    res.status(400);
    throw new Error('userId, type, title, and message are required');
  }

  // Check if user exists
  const user = await User.findById(userId);
  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  const notification = await Notification.createNotification(userId, {
    type,
    title,
    message,
    data,
    priority: priority || 'medium',
    actionUrl,
    actionText
  });

  res.status(201).json({
    success: true,
    message: 'Notification created successfully',
    data: notification
  });
});

// @desc    Bulk create notifications (Admin/Vendor only)
// @route   POST /api/notifications/bulk
// @access  Private/Admin/Vendor
const bulkCreateNotifications = asyncHandler(async (req, res) => {
  const { userIds, type, title, message, data, priority, actionUrl, actionText } = req.body;

  // Validate required fields
  if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
    res.status(400);
    throw new Error('userIds array is required');
  }

  if (!type || !title || !message) {
    res.status(400);
    throw new Error('type, title, and message are required');
  }

  // Check if users exist
  const users = await User.find({ _id: { $in: userIds } });
  if (users.length !== userIds.length) {
    res.status(404);
    throw new Error('Some users not found');
  }

  const notifications = await Notification.createForMultipleUsers(userIds, {
    type,
    title,
    message,
    data,
    priority: priority || 'medium',
    actionUrl,
    actionText
  });

  res.status(201).json({
    success: true,
    message: `Notifications created for ${notifications.length} users`,
    data: { count: notifications.length }
  });
});

// @desc    Send order notification
// @route   POST /api/notifications/order
// @access  Private/Admin/Vendor
const sendOrderNotification = asyncHandler(async (req, res) => {
  const { orderId, type } = req.body;

  // This would typically be called from orderController
  const order = {
    _id: orderId,
    orderId: `ORD${Date.now()}`,
    user: req.body.userId || req.user._id
  };

  const notification = await Notification.sendOrderNotification(order, type);

  res.json({
    success: true,
    message: 'Order notification sent',
    data: notification
  });
});

// @desc    Send vendor notification
// @route   POST /api/notifications/vendor
// @access  Private/Admin
const sendVendorNotification = asyncHandler(async (req, res) => {
  const { vendorId, type, data } = req.body;

  const notification = await Notification.sendVendorNotification(vendorId, type, data);

  res.json({
    success: true,
    message: 'Vendor notification sent',
    data: notification
  });
});

// @desc    Subscribe to notification channels
// @route   POST /api/notifications/user/subscribe
// @access  Private
const subscribeToNotifications = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { channels } = req.body;

  await User.findByIdAndUpdate(userId, {
    'notificationPreferences.subscribedChannels': channels
  });

  res.json({
    success: true,
    message: 'Successfully subscribed to notification channels'
  });
});

// @desc    Update notification preferences
// @route   PUT /api/notifications/user/preferences
// @access  Private
const updateNotificationPreferences = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { preferences } = req.body;

  await User.findByIdAndUpdate(userId, {
    'notificationPreferences': preferences
  });

  res.json({
    success: true,
    message: 'Notification preferences updated successfully'
  });
});

// @desc    Get all notifications (Admin only)
// @route   GET /api/notifications
// @access  Private/Admin
const getAllNotifications = asyncHandler(async (req, res) => {
  const { page = 1, limit = 50, read, type, userId } = req.query;
  const skip = (page - 1) * limit;
  
  const filter = {};
  if (read !== undefined) filter.read = read === 'true';
  if (type) filter.type = type;
  if (userId) filter.user = userId;
  
  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort('-createdAt')
      .skip(skip)
      .limit(parseInt(limit))
      .populate('user', 'name email')
      .lean(),
    Notification.countDocuments(filter)
  ]);
  
  res.json({
    success: true,
    data: {
      notifications,
      total,
      pages: Math.ceil(total / limit),
      page: parseInt(page),
      limit: parseInt(limit)
    }
  });
});

// @desc    Delete old notifications (Admin only)
// @route   DELETE /api/notifications/cleanup/old
// @access  Private/Admin
const deleteOldNotifications = asyncHandler(async (req, res) => {
  const days = parseInt(req.query.days) || 30;
  const deletedCount = await Notification.deleteOldNotifications(days);
  
  res.json({
    success: true,
    message: `Deleted ${deletedCount} old notifications`,
    data: { deletedCount }
  });
});

module.exports = {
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
};