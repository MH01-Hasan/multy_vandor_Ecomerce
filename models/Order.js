import { Schema, model } from 'mongoose';

const orderItemSchema = new Schema({
  product: {
    type: Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  variant: {
    name: String,
    value: String
  },
  name: {
    type: String,
    required: true
  },
  image: String,
  price: {
    type: Number,
    required: true,
    min: 0
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  total: {
    type: Number,
    required: true,
    min: 0
  },
  tax: {
    type: Number,
    default: 0
  },
  discount: {
    type: Number,
    default: 0
  },
  vendor: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'],
    default: 'pending'
  },
  trackingNumber: String,
  shippingCarrier: String,
  estimatedDelivery: Date,
  actualDelivery: Date,
  cancellationReason: String,
  refundReason: String
});

const orderSchema = new Schema({
  orderId: {
    type: String,
    unique: true,
    required: true,
    index: true
  },
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  items: [orderItemSchema],
  subtotal: {
    type: Number,
    required: true,
    min: 0
  },
  discount: {
    type: Number,
    default: 0,
    min: 0
  },
  tax: {
    type: Number,
    default: 0,
    min: 0
  },
  shipping: {
    type: Number,
    default: 0,
    min: 0
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0
  },
  paymentMethod: {
    type: String,
    required: true,
    enum: ['cash_on_delivery', 'card', 'paypal', 'stripe', 'razorpay', 'sslcommerz']
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'],
    default: 'pending',
    index: true
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'],
    default: 'pending',
    index: true
  },
  shippingAddress: {
    name: String,
    phone: String,
    street: String,
    city: String,
    state: String,
    country: String,
    zipCode: String,
    instructions: String
  },
  billingAddress: {
    name: String,
    phone: String,
    street: String,
    city: String,
    state: String,
    country: String,
    zipCode: String
  },
  shippingMethod: {
    type: String,
    enum: ['standard', 'express', 'overnight'],
    default: 'standard'
  },
  tracking: {
    number: String,
    url: String,
    carrier: String
  },
  notes: String,
  customerNotes: String,
  internalNotes: String,
  coupon: {
    code: String,
    discount: Number
  },
  invoiceId: {
    type: String,
    unique: true,
    sparse: true
  },
  invoiceUrl: String,
  refundAmount: {
    type: Number,
    default: 0,
    min: 0
  },
  refundReason: String,
  refundNotes: String,
  commission: {
    type: Number,
    default: 0,
    min: 0
  },
  vendorEarnings: {
    type: Number,
    default: 0,
    min: 0
  },
  platformFee: {
    type: Number,
    default: 0,
    min: 0
  },
  metadata: {
    type: Map,
    of: String
  },
  ipAddress: String,
  userAgent: String,
  device: String,
  estimatedDelivery: {
    from: Date,
    to: Date
  },
  deliveredAt: Date,
  cancelledAt: Date,
  refundedAt: Date
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
orderSchema.index({ orderId: 1 }, { unique: true });
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'items.vendor': 1 });
orderSchema.index({ 'items.status': 1 });
orderSchema.index({ totalAmount: 1 });

// Virtual for formatted order ID
orderSchema.virtual('formattedOrderId').get(function() {
  return `#${this.orderId.toUpperCase()}`;
});

// Virtual for order age in days
orderSchema.virtual('ageInDays').get(function() {
  return Math.floor((Date.now() - this.createdAt) / (1000 * 60 * 60 * 24));
});

// Virtual for isCancellable
orderSchema.virtual('isCancellable').get(function() {
  return ['pending', 'confirmed', 'processing'].includes(this.status);
});

// Virtual for isRefundable
orderSchema.virtual('isRefundable').get(function() {
  return this.status === 'delivered' && 
         this.paymentStatus === 'paid' &&
         (this.deliveredAt && Date.now() - this.deliveredAt < 30 * 24 * 60 * 60 * 1000); // 30 days
});

// Virtual for vendor orders
orderSchema.virtual('vendorOrders', {
  ref: 'Order',
  localField: '_id',
  foreignField: 'items.vendor',
  justOne: false
});

// Generate order ID before save
orderSchema.pre('save', async function(next) {
  if (!this.orderId) {
    const timestamp = Date.now().toString();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    this.orderId = `ORD-${timestamp.slice(-6)}-${random}`;
  }
  
  if (!this.invoiceId && this.status === 'confirmed') {
    const timestamp = Date.now().toString();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.invoiceId = `INV-${timestamp.slice(-6)}-${random}`;
  }
  
  next();
});

// Calculate totals before save
orderSchema.pre('save', function(next) {
  // Calculate item totals
  this.items.forEach(item => {
    item.total = (item.price * item.quantity) - item.discount + item.tax;
  });
  
  // Calculate order totals
  this.subtotal = this.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  this.totalAmount = this.subtotal - this.discount + this.tax + this.shipping;
  
  // Calculate vendor earnings and commission
  if (this.items.length > 0) {
    const vendorItems = {};
    
    this.items.forEach(item => {
      if (!vendorItems[item.vendor]) {
        vendorItems[item.vendor] = {
          subtotal: 0,
          commission: 0
        };
      }
      vendorItems[item.vendor].subtotal += item.total;
    });
    
    // For now, use flat 10% commission
    // In production, get commission rate from vendor profile
    this.commission = this.subtotal * 0.10;
    this.vendorEarnings = this.subtotal - this.commission;
    this.platformFee = this.commission;
  }
  
  next();
});

// Update user stats after order delivery
orderSchema.post('save', async function(doc, next) {
  if (doc.status === 'delivered' && doc.paymentStatus === 'paid') {
    const User = model('User');
    
    // Update user stats
    await User.findByIdAndUpdate(doc.user, {
      $inc: {
        'stats.totalOrders': 1,
        'stats.totalSpent': doc.totalAmount
      },
      $set: {
        'stats.lastOrderDate': new Date()
      }
    });
    
    // Update product purchase counts
    const Product = model('Product');
    
    for (const item of doc.items) {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { purchaseCount: item.quantity }
      });
    }
  }
  
  next();
});

// Methods
orderSchema.methods.updateItemStatus = async function(itemIndex, status, data = {}) {
  if (itemIndex >= 0 && itemIndex < this.items.length) {
    this.items[itemIndex].status = status;
    
    if (status === 'shipped' && data.trackingNumber) {
      this.items[itemIndex].trackingNumber = data.trackingNumber;
      this.items[itemIndex].shippingCarrier = data.carrier;
      this.items[itemIndex].estimatedDelivery = data.estimatedDelivery;
    } else if (status === 'delivered') {
      this.items[itemIndex].actualDelivery = new Date();
    } else if (status === 'cancelled') {
      this.items[itemIndex].cancellationReason = data.reason;
    } else if (status === 'refunded') {
      this.items[itemIndex].refundReason = data.reason;
    }
    
    // Update overall order status based on item statuses
    await this.updateOverallStatus();
    await this.save();
  }
};

orderSchema.methods.updateOverallStatus = async function() {
  const itemStatuses = this.items.map(item => item.status);
  
  if (itemStatuses.every(status => status === 'delivered')) {
    this.status = 'delivered';
    this.deliveredAt = new Date();
  } else if (itemStatuses.every(status => status === 'cancelled')) {
    this.status = 'cancelled';
    this.cancelledAt = new Date();
  } else if (itemStatuses.every(status => status === 'refunded')) {
    this.status = 'refunded';
    this.refundedAt = new Date();
  } else if (itemStatuses.some(status => status === 'shipped')) {
    this.status = 'shipped';
  } else if (itemStatuses.some(status => status === 'processing')) {
    this.status = 'processing';
  } else if (itemStatuses.some(status => status === 'confirmed')) {
    this.status = 'confirmed';
  }
  
  await this.save();
};

orderSchema.methods.cancelOrder = async function(reason, cancelledBy = 'customer') {
  if (!this.isCancellable) {
    throw new Error('Order cannot be cancelled');
  }
  
  this.status = 'cancelled';
  this.cancelledAt = new Date();
  this.internalNotes = `Cancelled by ${cancelledBy}. Reason: ${reason}`;
  
  // Cancel all items
  this.items.forEach(item => {
    item.status = 'cancelled';
    item.cancellationReason = reason;
  });
  
  // Update payment status if paid
  if (this.paymentStatus === 'paid') {
    this.paymentStatus = 'refunded';
    this.refundAmount = this.totalAmount;
    this.refundReason = reason;
  }
  
  await this.save();
};

orderSchema.methods.initiateRefund = async function(amount, reason, notes = '') {
  if (!this.isRefundable) {
    throw new Error('Order cannot be refunded');
  }
  
  if (amount > this.totalAmount - this.refundAmount) {
    throw new Error('Refund amount exceeds available amount');
  }
  
  this.refundAmount += amount;
  this.refundReason = reason;
  this.refundNotes = notes;
  
  if (this.refundAmount === this.totalAmount) {
    this.status = 'refunded';
    this.paymentStatus = 'refunded';
    this.refundedAt = new Date();
    
    // Refund all items
    this.items.forEach(item => {
      item.status = 'refunded';
      item.refundReason = reason;
    });
  } else {
    this.paymentStatus = 'partially_refunded';
  }
  
  await this.save();
};

// Statics
orderSchema.statics.generateOrderId = function() {
  const timestamp = Date.now().toString();
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `ORD-${timestamp.slice(-6)}-${random}`;
};

orderSchema.statics.findByUserId = async function(userId, options = {}) {
  const { page = 1, limit = 10, status } = options;
  const skip = (page - 1) * limit;
  
  const filter = { user: userId };
  if (status) filter.status = status;
  
  const [orders, total] = await Promise.all([
    this.find(filter)
      .populate('items.product', 'name slug images')
      .populate('items.vendor', 'name vendorProfile.storeName')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter)
  ]);
  
  return {
    orders,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

orderSchema.statics.findByVendorId = async function(vendorId, options = {}) {
  const { page = 1, limit = 10, status } = options;
  const skip = (page - 1) * limit;
  
  const filter = { 'items.vendor': vendorId };
  if (status) filter['items.status'] = status;
  
  const [orders, total] = await Promise.all([
    this.find(filter)
      .populate('user', 'name email phone')
      .populate('items.product', 'name slug images')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter)
  ]);
  
  return {
    orders,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

orderSchema.statics.getSalesReport = async function(startDate, endDate, vendorId = null) {
  const matchStage = {
    createdAt: { $gte: new Date(startDate), $lte: new Date(endDate) },
    status: 'delivered',
    paymentStatus: 'paid'
  };
  
  if (vendorId) {
    matchStage['items.vendor'] = vendorId;
  }
  
  const report = await this.aggregate([
    { $match: matchStage },
    { $unwind: '$items' },
    {
      $group: {
        _id: {
          date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          vendor: '$items.vendor'
        },
        totalOrders: { $sum: 1 },
        totalItems: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.total' },
        totalTax: { $sum: '$items.tax' },
        totalDiscount: { $sum: '$items.discount' }
      }
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id.vendor',
        foreignField: '_id',
        as: 'vendor'
      }
    },
    { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        date: '$_id.date',
        vendorId: '$_id.vendor',
        vendorName: '$vendor.vendorProfile.storeName',
        totalOrders: 1,
        totalItems: 1,
        totalRevenue: 1,
        totalTax: 1,
        totalDiscount: 1
      }
    },
    { $sort: { date: 1 } }
  ]);
  
  return report;
};

const Order = model('Order', orderSchema);

export default Order;