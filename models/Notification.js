const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  type: {
    type: String,
    required: true,
    enum: [
      'order_placed',
      'order_shipped',
      'order_delivered',
      'order_cancelled',
      'payment_received',
      'payment_failed',
      'product_review',
      'vendor_approval',
      'vendor_suspended',
      'low_stock',
      'price_drop',
      'back_in_stock',
      'new_message',
      'system_alert',
      'promotional'
    ],
    index: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000
  },
  data: {
    type: Map,
    of: mongoose.Schema.Types.Mixed
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium',
    index: true
  },
  read: {
    type: Boolean,
    default: false,
    index: true
  },
  readAt: Date,
  actionUrl: String,
  actionText: String,
  icon: String,
  image: String,
  expiresAt: Date,
  sentVia: [{
    type: String,
    enum: ['in_app', 'email', 'push', 'sms']
  }],
  metadata: {
    type: Map,
    of: String
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
notificationSchema.index({ user: 1, read: 1, createdAt: -1 });
notificationSchema.index({ user: 1, type: 1 });
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
notificationSchema.index({ createdAt: -1 });

// Virtual for isExpired
notificationSchema.virtual('isExpired').get(function() {
  return this.expiresAt && this.expiresAt < new Date();
});

// Methods
notificationSchema.methods.markAsRead = async function() {
  if (!this.read) {
    this.read = true;
    this.readAt = new Date();
    await this.save();
  }
  return this;
};

notificationSchema.methods.markAsUnread = async function() {
  if (this.read) {
    this.read = false;
    this.readAt = null;
    await this.save();
  }
  return this;
};

// Static methods
notificationSchema.statics.createNotification = async function(userId, notificationData) {
  const notification = new this({
    user: userId,
    ...notificationData
  });
  
  await notification.save();
  
  // Emit socket event if user is online
  // This would require socket.io integration
  
  return notification;
};

notificationSchema.statics.createForMultipleUsers = async function(userIds, notificationData) {
  const notifications = userIds.map(userId => ({
    user: userId,
    ...notificationData
  }));
  
  await this.insertMany(notifications);
  
  // Emit socket events for online users
  // This would require socket.io integration
  
  return notifications;
};

notificationSchema.statics.getUserNotifications = async function(userId, options = {}) {
  const { 
    page = 1, 
    limit = 20, 
    read, 
    type,
    priority,
    unreadOnly = false 
  } = options;
  
  const skip = (page - 1) * limit;
  
  const filter = { user: userId };
  
  if (read !== undefined) {
    filter.read = read;
  } else if (unreadOnly) {
    filter.read = false;
  }
  
  if (type) {
    filter.type = type;
  }
  
  if (priority) {
    filter.priority = priority;
  }
  
  const [notifications, total, unreadCount] = await Promise.all([
    this.find(filter)
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter),
    this.countDocuments({ ...filter, read: false })
  ]);
  
  return {
    notifications,
    total,
    unreadCount,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

notificationSchema.statics.markAllAsRead = async function(userId) {
  const result = await this.updateMany(
    { user: userId, read: false },
    { 
      $set: { 
        read: true, 
        readAt: new Date() 
      } 
    }
  );
  
  return result.modifiedCount;
};

notificationSchema.statics.deleteOldNotifications = async function(days = 30) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  
  const result = await this.deleteMany({
    read: true,
    createdAt: { $lt: cutoffDate }
  });
  
  return result.deletedCount;
};

notificationSchema.statics.sendOrderNotification = async function(order, type) {
  const notificationTypes = {
    order_placed: {
      title: 'Order Placed Successfully',
      message: `Your order #${order.orderId} has been placed successfully.`,
      data: { orderId: order._id, orderNumber: order.orderId }
    },
    order_shipped: {
      title: 'Order Shipped',
      message: `Your order #${order.orderId} has been shipped.`,
      data: { orderId: order._id, orderNumber: order.orderId }
    },
    order_delivered: {
      title: 'Order Delivered',
      message: `Your order #${order.orderId} has been delivered.`,
      data: { orderId: order._id, orderNumber: order.orderId }
    },
    order_cancelled: {
      title: 'Order Cancelled',
      message: `Your order #${order.orderId} has been cancelled.`,
      data: { orderId: order._id, orderNumber: order.orderId }
    }
  };
  
  if (!notificationTypes[type]) {
    throw new Error(`Invalid notification type: ${type}`);
  }
  
  const notificationData = {
    ...notificationTypes[type],
    type: type,
    actionUrl: `/orders/${order.orderId}`,
    actionText: 'View Order',
    priority: type === 'order_cancelled' ? 'high' : 'medium'
  };
  
  return await this.createNotification(order.user, notificationData);
};

notificationSchema.statics.sendVendorNotification = async function(vendorId, type, data = {}) {
  const notificationTypes = {
    vendor_approval: {
      title: 'Vendor Account Approved',
      message: 'Your vendor account has been approved. You can now start selling.',
      priority: 'high'
    },
    vendor_suspended: {
      title: 'Vendor Account Suspended',
      message: data.reason || 'Your vendor account has been suspended.',
      priority: 'urgent'
    },
    low_stock: {
      title: 'Low Stock Alert',
      message: `Product "${data.productName}" is running low on stock.`,
      priority: 'medium',
      data: { productId: data.productId }
    },
    new_order: {
      title: 'New Order Received',
      message: `You have received a new order #${data.orderId}.`,
      priority: 'medium',
      data: { orderId: data.orderId }
    }
  };
  
  if (!notificationTypes[type]) {
    throw new Error(`Invalid notification type: ${type}`);
  }
  
  const notificationData = {
    ...notificationTypes[type],
    type: type,
    actionUrl: type === 'new_order' ? `/vendor/orders/${data.orderId}` : '/vendor/dashboard',
    actionText: 'View Details'
  };
  
  return await this.createNotification(vendorId, notificationData);
};

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;