const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  paymentId: {
    type: String,
    unique: true,
    required: true,
    index: true
  },
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    required: true,
    index: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  currency: {
    type: String,
    default: 'USD',
    uppercase: true
  },
  paymentMethod: {
    type: String,
    required: true,
    enum: ['cash_on_delivery', 'card', 'paypal', 'stripe', 'razorpay', 'sslcommerz']
  },
  gateway: {
    type: String,
    required: true,
    enum: ['stripe', 'razorpay', 'sslcommerz', 'paypal', 'cod']
  },
  gatewayTransactionId: {
    type: String,
    index: true
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'refunded', 'partially_refunded', 'cancelled'],
    default: 'pending',
    index: true
  },
  paymentDetails: {
    card: {
      last4: String,
      brand: String,
      country: String,
      expMonth: Number,
      expYear: Number
    },
    paypal: {
      payerId: String,
      payerEmail: String
    },
    bank: {
      name: String,
      iban: String,
      swift: String
    }
  },
  billingAddress: {
    name: String,
    email: String,
    phone: String,
    street: String,
    city: String,
    state: String,
    country: String,
    zipCode: String
  },
  refunds: [{
    refundId: String,
    amount: Number,
    reason: String,
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed']
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  }],
  error: {
    code: String,
    message: String,
    gatewayMessage: String
  },
  metadata: {
    type: Map,
    of: String
  },
  ipAddress: String,
  userAgent: String,
  completedAt: Date,
  failedAt: Date,
  refundedAt: Date
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
paymentSchema.index({ paymentId: 1 }, { unique: true });
paymentSchema.index({ order: 1 });
paymentSchema.index({ user: 1 });
paymentSchema.index({ gatewayTransactionId: 1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ gateway: 1 });
paymentSchema.index({ createdAt: -1 });

// Virtual for formatted amount
paymentSchema.virtual('formattedAmount').get(function() {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: this.currency
  }).format(this.amount);
});

// Virtual for isRefundable
paymentSchema.virtual('isRefundable').get(function() {
  return this.status === 'completed' && 
         !['refunded', 'partially_refunded'].includes(this.status) &&
         (!this.completedAt || Date.now() - this.completedAt < 90 * 24 * 60 * 60 * 1000); // 90 days
});

// Virtual for isSuccessful
paymentSchema.virtual('isSuccessful').get(function() {
  return this.status === 'completed';
});

// Generate payment ID before save
paymentSchema.pre('save', function(next) {
  if (!this.paymentId) {
    const timestamp = Date.now().toString();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    this.paymentId = `PAY-${timestamp.slice(-6)}-${random}`;
  }
  next();
});

// Update order payment status when payment is saved
paymentSchema.post('save', async function(doc) {
  const Order = mongoose.model('Order');
  
  if (doc.status === 'completed') {
    await Order.findByIdAndUpdate(doc.order, {
      paymentStatus: 'paid',
      $set: { 
        'metadata.paymentCompletedAt': new Date(),
        'metadata.paymentGateway': doc.gateway,
        'metadata.paymentTransactionId': doc.gatewayTransactionId
      }
    });
  } else if (doc.status === 'failed') {
    await Order.findByIdAndUpdate(doc.order, {
      paymentStatus: 'failed',
      $set: { 
        'metadata.paymentFailedAt': new Date(),
        'metadata.paymentError': doc.error?.message
      }
    });
  } else if (doc.status === 'refunded' || doc.status === 'partially_refunded') {
    await Order.findByIdAndUpdate(doc.order, {
      paymentStatus: doc.status,
      $set: { 
        'metadata.lastRefundedAt': new Date()
      }
    });
  }
});

// Methods
paymentSchema.methods.initiateRefund = async function(amount, reason) {
  if (!this.isRefundable) {
    throw new Error('Payment cannot be refunded');
  }
  
  if (amount > this.amount - this.getTotalRefunded()) {
    throw new Error('Refund amount exceeds available amount');
  }
  
  const refundId = `REF-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  
  this.refunds.push({
    refundId,
    amount,
    reason,
    status: 'pending'
  });
  
  // Update payment status
  const totalRefunded = this.getTotalRefunded() + amount;
  
  if (totalRefunded >= this.amount) {
    this.status = 'refunded';
    this.refundedAt = new Date();
  } else {
    this.status = 'partially_refunded';
  }
  
  await this.save();
  
  // In production, initiate refund with payment gateway
  // await this.processGatewayRefund(refundId, amount, reason);
  
  return {
    refundId,
    amount,
    status: 'pending'
  };
};

paymentSchema.methods.getTotalRefunded = function() {
  return this.refunds
    .filter(refund => refund.status === 'completed')
    .reduce((total, refund) => total + refund.amount, 0);
};

paymentSchema.methods.updateRefundStatus = async function(refundId, status, gatewayRefundId = null) {
  const refund = this.refunds.find(r => r.refundId === refundId);
  
  if (!refund) {
    throw new Error('Refund not found');
  }
  
  refund.status = status;
  
  if (gatewayRefundId) {
    refund.gatewayRefundId = gatewayRefundId;
  }
  
  await this.save();
  
  // Update order if all refunds are completed
  if (status === 'completed' && this.getTotalRefunded() >= this.amount) {
    this.status = 'refunded';
    this.refundedAt = new Date();
    await this.save();
  }
  
  return refund;
};

// Static methods
paymentSchema.statics.findByOrderId = async function(orderId) {
  return await this.findOne({ order: orderId })
    .populate('order', 'orderId totalAmount status')
    .populate('user', 'name email');
};

paymentSchema.statics.findByUserId = async function(userId, options = {}) {
  const { page = 1, limit = 10, status } = options;
  const skip = (page - 1) * limit;
  
  const filter = { user: userId };
  if (status) filter.status = status;
  
  const [payments, total] = await Promise.all([
    this.find(filter)
      .populate('order', 'orderId totalAmount')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter)
  ]);
  
  return {
    payments,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

paymentSchema.statics.createPayment = async function(order, paymentData) {
  const Payment = mongoose.model('Payment');
  
  const payment = new Payment({
    order: order._id,
    user: order.user,
    amount: order.totalAmount,
    currency: 'USD',
    paymentMethod: paymentData.paymentMethod,
    gateway: paymentData.gateway || paymentData.paymentMethod,
    billingAddress: order.billingAddress || order.shippingAddress,
    ipAddress: paymentData.ipAddress,
    userAgent: paymentData.userAgent,
    metadata: paymentData.metadata || {}
  });
  
  await payment.save();
  return payment;
};

paymentSchema.statics.processStripePayment = async function(paymentId, stripeData) {
  const payment = await this.findById(paymentId);
  
  if (!payment) {
    throw new Error('Payment not found');
  }
  
  // Update payment with Stripe data
  payment.gatewayTransactionId = stripeData.id;
  payment.paymentDetails = {
    card: {
      last4: stripeData.card?.last4,
      brand: stripeData.card?.brand,
      country: stripeData.card?.country,
      expMonth: stripeData.card?.exp_month,
      expYear: stripeData.card?.exp_year
    }
  };
  
  if (stripeData.status === 'succeeded') {
    payment.status = 'completed';
    payment.completedAt = new Date();
  } else {
    payment.status = 'failed';
    payment.failedAt = new Date();
    payment.error = {
      code: stripeData.error?.code,
      message: stripeData.error?.message,
      gatewayMessage: stripeData.error?.message
    };
  }
  
  await payment.save();
  return payment;
};

paymentSchema.statics.processRazorpayPayment = async function(paymentId, razorpayData) {
  const payment = await this.findById(paymentId);
  
  if (!payment) {
    throw new Error('Payment not found');
  }
  
  // Update payment with Razorpay data
  payment.gatewayTransactionId = razorpayData.id;
  
  if (razorpayData.status === 'captured') {
    payment.status = 'completed';
    payment.completedAt = new Date();
  } else {
    payment.status = 'failed';
    payment.failedAt = new Date();
    payment.error = {
      code: razorpayData.error?.code,
      message: razorpayData.error?.description,
      gatewayMessage: razorpayData.error?.description
    };
  }
  
  await payment.save();
  return payment;
};

paymentSchema.statics.getPaymentStats = async function(startDate, endDate) {
  const stats = await this.aggregate([
    {
      $match: {
        createdAt: {
          $gte: new Date(startDate),
          $lte: new Date(endDate)
        }
      }
    },
    {
      $group: {
        _id: {
          status: '$status',
          gateway: '$gateway'
        },
        count: { $sum: 1 },
        totalAmount: { $sum: '$amount' }
      }
    },
    {
      $group: {
        _id: '$_id.status',
        gateways: {
          $push: {
            gateway: '$_id.gateway',
            count: '$count',
            amount: '$totalAmount'
          }
        },
        totalCount: { $sum: '$count' },
        totalAmount: { $sum: '$totalAmount' }
      }
    },
    { $sort: { totalAmount: -1 } }
  ]);
  
  return stats;
};

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = Payment;