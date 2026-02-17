const Order = require('../models/Order').default;
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Payment = require('../models/Payment');
const Notification = require('../models/Notification');
const { AppError, catchAsync } = require('../middleware/errorMiddleware');

// @desc    Create order from cart
// @route   POST /api/v1/orders
// @access  Private
exports.createOrder = catchAsync(async (req, res, next) => {
  const {
    paymentMethod,
    shippingAddress,
    billingAddress,
    notes,
    coupon
  } = req.body;

  // Validate required fields
  if (!paymentMethod || !shippingAddress) {
    return next(new AppError('Payment method and shipping address are required', 400));
  }

  // Get user IP and user agent
  const ipAddress = req.ip || req.connection.remoteAddress;
  const userAgent = req.headers['user-agent'];

  // Create order from cart
  const order = await Cart.createOrderFromCart(req.user._id, {
    paymentMethod,
    shippingAddress,
    billingAddress,
    notes,
    ipAddress,
    userAgent
  });

  // Create payment record
  const payment = await Payment.createPayment(order, {
    paymentMethod,
    gateway: paymentMethod === 'cash_on_delivery' ? 'cod' : paymentMethod,
    ipAddress,
    userAgent
  });

  // Send order confirmation notification
  await Notification.sendOrderNotification(order, 'order_placed');

  // Send notifications to vendors
  for (const item of order.items) {
    await Notification.sendVendorNotification(
      item.vendor,
      'new_order',
      { orderId: order.orderId }
    );
  }

  res.status(201).json({
    success: true,
    message: 'Order created successfully',
    data: {
      order,
      payment
    }
  });
});

// @desc    Get all orders (Admin/Vendor)
// @route   GET /api/v1/orders
// @access  Private (Admin/Vendor)
exports.getAllOrders = catchAsync(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    paymentStatus,
    startDate,
    endDate,
    search
  } = req.query;

  const skip = (page - 1) * limit;
  const filter = {};

  // Admin can see all orders, vendor can only see their orders
  if (req.user.role === 'vendor') {
    filter['items.vendor'] = req.user._id;
  }

  if (status) filter.status = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;

  // Date range filter
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  // Search by order ID or customer email
  if (search) {
    filter.$or = [
      { orderId: { $regex: search, $options: 'i' } },
      { invoiceId: { $regex: search, $options: 'i' } }
    ];
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate('user', 'name email')
      .populate('items.product', 'name images')
      .populate('items.vendor', 'name vendorProfile.storeName')
      .sort('-createdAt')
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Order.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    data: orders,
    total,
    pages: Math.ceil(total / limit),
    page: parseInt(page),
    limit: parseInt(limit)
  });
});

// @desc    Get single order
// @route   GET /api/v1/orders/:id
// @access  Private
exports.getOrder = catchAsync(async (req, res, next) => {
  let order;

  if (req.user.role === 'admin') {
    // Admin can see any order
    order = await Order.findById(req.params.id)
      .populate('user', 'name email phone')
      .populate('items.product', 'name slug images')
      .populate('items.vendor', 'name email vendorProfile.storeName vendorProfile.contactPhone');
  } else if (req.user.role === 'vendor') {
    // Vendor can only see their orders
    order = await Order.findOne({
      _id: req.params.id,
      'items.vendor': req.user._id
    })
    .populate('user', 'name email phone')
    .populate('items.product', 'name slug images')
    .populate('items.vendor', 'name email vendorProfile.storeName');
  } else {
    // Regular user can only see their own orders
    order = await Order.findOne({
      _id: req.params.id,
      user: req.user._id
    })
    .populate('items.product', 'name slug images')
    .populate('items.vendor', 'name vendorProfile.storeName vendorProfile.storeLogo');
  }

  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Get payment details
  const payment = await Payment.findOne({ order: order._id });

  res.status(200).json({
    success: true,
    data: {
      order,
      payment
    }
  });
});

// @desc    Get order by order ID
// @route   GET /api/v1/orders/order-id/:orderId
// @access  Private
exports.getOrderByOrderId = catchAsync(async (req, res, next) => {
  let order;

  if (req.user.role === 'admin') {
    order = await Order.findOne({ orderId: req.params.orderId });
  } else if (req.user.role === 'vendor') {
    order = await Order.findOne({
      orderId: req.params.orderId,
      'items.vendor': req.user._id
    });
  } else {
    order = await Order.findOne({
      orderId: req.params.orderId,
      user: req.user._id
    });
  }

  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  res.status(200).json({
    success: true,
    data: order
  });
});

// @desc    Update order status
// @route   PUT /api/v1/orders/:id/status
// @access  Private (Admin/Vendor)
exports.updateOrderStatus = catchAsync(async (req, res, next) => {
  const { status, notes } = req.body;

  if (!status) {
    return next(new AppError('Status is required', 400));
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Check permissions
  if (req.user.role === 'vendor') {
    // Vendor can only update their items
    const hasItems = order.items.some(item => 
      item.vendor.toString() === req.user._id.toString()
    );
    
    if (!hasItems) {
      return next(new AppError('Not authorized to update this order', 403));
    }
  }

  // Update order status
  order.status = status;
  
  if (notes) {
    order.internalNotes = notes;
  }

  // Update timestamps based on status
  if (status === 'delivered') {
    order.deliveredAt = new Date();
  } else if (status === 'cancelled') {
    order.cancelledAt = new Date();
  } else if (status === 'refunded') {
    order.refundedAt = new Date();
  }

  await order.save();

  // Send notification to user
  await Notification.sendOrderNotification(order, `order_${status}`);

  res.status(200).json({
    success: true,
    message: 'Order status updated successfully',
    data: { status: order.status }
  });
});

// @desc    Update order item status (for vendors)
// @route   PUT /api/v1/orders/:id/items/:itemId/status
// @access  Private (Vendor)
exports.updateOrderItemStatus = catchAsync(async (req, res, next) => {
  const { status, trackingNumber, carrier, estimatedDelivery, reason } = req.body;

  if (!status) {
    return next(new AppError('Status is required', 400));
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Find the item
  const itemIndex = order.items.findIndex(
    item => item._id.toString() === req.params.itemId
  );

  if (itemIndex === -1) {
    return next(new AppError('Order item not found', 404));
  }

  // Check if vendor owns this item
  if (order.items[itemIndex].vendor.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to update this item', 403));
  }

  // Update item status
  const data = {};
  if (trackingNumber) data.trackingNumber = trackingNumber;
  if (carrier) data.carrier = carrier;
  if (estimatedDelivery) data.estimatedDelivery = new Date(estimatedDelivery);
  if (reason) data.reason = reason;

  await order.updateItemStatus(itemIndex, status, data);

  // Send notification for shipping
  if (status === 'shipped' && trackingNumber) {
    await Notification.createNotification(order.user, {
      type: 'order_shipped',
      title: 'Order Shipped',
      message: `Your order #${order.orderId} has been shipped. Tracking number: ${trackingNumber}`,
      data: { orderId: order._id, trackingNumber },
      actionUrl: `/orders/${order.orderId}`,
      actionText: 'Track Order'
    });
  }

  res.status(200).json({
    success: true,
    message: 'Order item status updated',
    data: order.items[itemIndex]
  });
});

// @desc    Cancel order
// @route   PUT /api/v1/orders/:id/cancel
// @access  Private
exports.cancelOrder = catchAsync(async (req, res, next) => {
  const { reason } = req.body;

  if (!reason) {
    return next(new AppError('Cancellation reason is required', 400));
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Check permissions
  if (req.user.role === 'user' && order.user.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to cancel this order', 403));
  }

  if (req.user.role === 'vendor') {
    // Vendor can only cancel their items
    const vendorItems = order.items.filter(item => 
      item.vendor.toString() === req.user._id.toString()
    );
    
    if (vendorItems.length === 0) {
      return next(new AppError('Not authorized to cancel this order', 403));
    }
  }

  // Cancel order
  const cancelledBy = req.user.role === 'admin' ? 'admin' : 
                     req.user.role === 'vendor' ? 'vendor' : 'customer';
  
  await order.cancelOrder(reason, cancelledBy);

  // Send notification
  await Notification.sendOrderNotification(order, 'order_cancelled');

  res.status(200).json({
    success: true,
    message: 'Order cancelled successfully'
  });
});

// @desc    Request refund
// @route   POST /api/v1/orders/:id/refund
// @access  Private
exports.requestRefund = catchAsync(async (req, res, next) => {
  const { amount, reason, notes } = req.body;

  if (!amount || !reason) {
    return next(new AppError('Amount and reason are required', 400));
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Check permissions
  if (order.user.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to request refund for this order', 403));
  }

  // Request refund
  await order.initiateRefund(parseFloat(amount), reason, notes);

  // Create refund request notification for admin
  await Notification.createForMultipleUsers(
    await User.find({ role: 'admin' }).distinct('_id'),
    {
      type: 'system_alert',
      title: 'Refund Request',
      message: `Order #${order.orderId} has a refund request of $${amount}. Reason: ${reason}`,
      data: { orderId: order._id, amount, reason },
      priority: 'high',
      actionUrl: `/admin/orders/${order.orderId}`,
      actionText: 'Review Refund'
    }
  );

  res.status(200).json({
    success: true,
    message: 'Refund request submitted successfully'
  });
});

// @desc    Update shipping details
// @route   PUT /api/v1/orders/:id/shipping
// @access  Private (Admin/Vendor)
exports.updateShippingDetails = catchAsync(async (req, res, next) => {
  const { trackingNumber, carrier, url } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Check permissions
  if (req.user.role === 'vendor') {
    const hasItems = order.items.some(item => 
      item.vendor.toString() === req.user._id.toString()
    );
    
    if (!hasItems) {
      return next(new AppError('Not authorized to update this order', 403));
    }
  }

  // Update shipping details
  order.tracking = {
    number: trackingNumber || order.tracking?.number,
    carrier: carrier || order.tracking?.carrier,
    url: url || order.tracking?.url
  };

  await order.save();

  res.status(200).json({
    success: true,
    message: 'Shipping details updated',
    data: order.tracking
  });
});

// @desc    Get user orders
// @route   GET /api/v1/orders/user/me
// @access  Private
exports.getMyOrders = catchAsync(async (req, res, next) => {
  const { page = 1, limit = 10, status } = req.query;

  const orders = await Order.findByUserId(req.user._id, {
    page: parseInt(page),
    limit: parseInt(limit),
    status
  });

  res.status(200).json({
    success: true,
    ...orders
  });
});

// @desc    Get vendor orders
// @route   GET /api/v1/orders/vendor/me
// @access  Private (Vendor)
exports.getVendorOrders = catchAsync(async (req, res, next) => {
  if (req.user.role !== 'vendor') {
    return next(new AppError('Only vendors can access this endpoint', 403));
  }

  const { page = 1, limit = 10, status } = req.query;

  const orders = await Order.findByVendorId(req.user._id, {
    page: parseInt(page),
    limit: parseInt(limit),
    status
  });

  res.status(200).json({
    success: true,
    ...orders
  });
});

// @desc    Get sales report
// @route   GET /api/v1/orders/sales-report
// @access  Private (Admin/Vendor)
exports.getSalesReport = catchAsync(async (req, res, next) => {
  const { startDate, endDate, groupBy = 'daily' } = req.query;

  if (!startDate || !endDate) {
    return next(new AppError('Start date and end date are required', 400));
  }

  let vendorId = null;
  if (req.user.role === 'vendor') {
    vendorId = req.user._id;
  }

  const report = await Order.getSalesReport(startDate, endDate, vendorId);

  res.status(200).json({
    success: true,
    data: report
  });
});

// @desc    Create invoice
// @route   POST /api/v1/orders/:id/invoice
// @access  Private
exports.createInvoice = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  // Check permissions
  if (req.user.role === 'user' && order.user.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to create invoice for this order', 403));
  }

  if (req.user.role === 'vendor') {
    const hasItems = order.items.some(item => 
      item.vendor.toString() === req.user._id.toString()
    );
    
    if (!hasItems) {
      return next(new AppError('Not authorized to create invoice for this order', 403));
    }
  }

  // Generate invoice (simplified version)
  // In production, use a PDF generation library like pdfkit
  const invoice = {
    invoiceId: order.invoiceId || `INV-${order.orderId}`,
    orderId: order.orderId,
    date: new Date().toISOString().split('T')[0],
    customer: {
      name: order.shippingAddress.name,
      address: `${order.shippingAddress.street}, ${order.shippingAddress.city}, ${order.shippingAddress.country}`
    },
    items: order.items.map(item => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      total: item.total
    })),
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.tax,
    shipping: order.shipping,
    total: order.totalAmount,
    paymentStatus: order.paymentStatus,
    status: order.status
  };

  // Update order with invoice URL if generated
  if (!order.invoiceUrl) {
    order.invoiceUrl = `${process.env.BASE_URL}/api/v1/orders/${order._id}/invoice/pdf`;
    await order.save();
  }

  res.status(200).json({
    success: true,
    data: invoice
  });
});