const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  variant: {
    name: String,
    value: String,
    price: Number,
    sku: String
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    max: 1000
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  total: {
    type: Number,
    required: true,
    min: 0
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  addedAt: {
    type: Date,
    default: Date.now
  }
});

const cartSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true
  },
  items: [cartItemSchema],
  coupon: {
    code: String,
    discount: Number,
    type: {
      type: String,
      enum: ['percentage', 'fixed']
    }
  },
  shippingMethod: {
    type: String,
    enum: ['standard', 'express', 'overnight'],
    default: 'standard'
  },
  shippingCost: {
    type: Number,
    default: 0,
    min: 0
  },
  taxRate: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  notes: String,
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
cartSchema.index({ user: 1 }, { unique: true });
cartSchema.index({ 'items.product': 1 });
cartSchema.index({ 'items.vendor': 1 });
cartSchema.index({ updatedAt: -1 });

// Virtual for subtotal
cartSchema.virtual('subtotal').get(function() {
  return this.items.reduce((sum, item) => sum + item.total, 0);
});

// Virtual for tax amount
cartSchema.virtual('taxAmount').get(function() {
  return (this.subtotal * this.taxRate) / 100;
});

// Virtual for discount amount
cartSchema.virtual('discountAmount').get(function() {
  if (!this.coupon || !this.coupon.discount) return 0;
  
  if (this.coupon.type === 'percentage') {
    return (this.subtotal * this.coupon.discount) / 100;
  }
  return this.coupon.discount;
});

// Virtual for total amount
cartSchema.virtual('totalAmount').get(function() {
  return this.subtotal + this.taxAmount + this.shippingCost - this.discountAmount;
});

// Virtual for item count
cartSchema.virtual('itemCount').get(function() {
  return this.items.reduce((count, item) => count + item.quantity, 0);
});

// Virtual for vendor count
cartSchema.virtual('vendorCount').get(function() {
  const vendorIds = this.items.map(item => item.vendor?.toString()).filter(Boolean);
  return new Set(vendorIds).size;
});

// Calculate totals before save
cartSchema.pre('save', function(next) {
  // Calculate item totals
  this.items.forEach(item => {
    item.total = item.price * item.quantity;
  });
  next();
});

// Methods
cartSchema.methods.addItem = async function(product, quantity, variant = null) {
  const Product = mongoose.model('Product');
  const productDoc = await Product.findById(product);
  
  if (!productDoc) {
    throw new Error('Product not found');
  }
  
  if (productDoc.status !== 'published') {
    throw new Error('Product is not available for purchase');
  }
  
  // Check stock
  let availableStock = productDoc.stock;
  let variantPrice = productDoc.price;
  
  if (variant && productDoc.variations && productDoc.variations.length > 0) {
    const variation = productDoc.variations.find(v => v.name === variant.name);
    if (variation) {
      const variantValue = variation.values.find(v => v.value === variant.value);
      if (variantValue) {
        variantPrice = variantValue.price || productDoc.price;
        availableStock = variantValue.stock || productDoc.stock;
      }
    }
  }
  
  if (availableStock < quantity) {
    throw new Error(`Only ${availableStock} items available in stock`);
  }
  
  // Check if item already exists in cart
  const existingItemIndex = this.items.findIndex(item => {
    if (item.product.toString() !== product.toString()) return false;
    if (variant) {
      return item.variant?.name === variant.name && item.variant?.value === variant.value;
    }
    return !item.variant;
  });
  
  if (existingItemIndex > -1) {
    // Update existing item
    const newQuantity = this.items[existingItemIndex].quantity + quantity;
    if (newQuantity > availableStock) {
      throw new Error(`Cannot add more than ${availableStock} items`);
    }
    this.items[existingItemIndex].quantity = newQuantity;
    this.items[existingItemIndex].price = variantPrice;
  } else {
    // Add new item
    this.items.push({
      product,
      variant,
      quantity,
      price: variantPrice,
      total: variantPrice * quantity,
      vendor: productDoc.vendor
    });
  }
  
  await this.save();
  return this;
};

cartSchema.methods.updateItem = async function(itemId, quantity) {
  const itemIndex = this.items.findIndex(item => item._id.toString() === itemId);
  
  if (itemIndex === -1) {
    throw new Error('Item not found in cart');
  }
  
  if (quantity < 1) {
    // Remove item if quantity is less than 1
    this.items.splice(itemIndex, 1);
  } else {
    // Check stock
    const Product = mongoose.model('Product');
    const productDoc = await Product.findById(this.items[itemIndex].product);
    
    if (!productDoc) {
      throw new Error('Product not found');
    }
    
    let availableStock = productDoc.stock;
    
    if (this.items[itemIndex].variant && productDoc.variations) {
      const variation = productDoc.variations.find(v => v.name === this.items[itemIndex].variant.name);
      if (variation) {
        const variantValue = variation.values.find(v => v.value === this.items[itemIndex].variant.value);
        if (variantValue) {
          availableStock = variantValue.stock || productDoc.stock;
        }
      }
    }
    
    if (quantity > availableStock) {
      throw new Error(`Only ${availableStock} items available in stock`);
    }
    
    this.items[itemIndex].quantity = quantity;
  }
  
  await this.save();
  return this;
};

cartSchema.methods.removeItem = async function(itemId) {
  const itemIndex = this.items.findIndex(item => item._id.toString() === itemId);
  
  if (itemIndex === -1) {
    throw new Error('Item not found in cart');
  }
  
  this.items.splice(itemIndex, 1);
  await this.save();
  return this;
};

cartSchema.methods.clearCart = async function() {
  this.items = [];
  this.coupon = null;
  this.shippingMethod = 'standard';
  this.shippingCost = 0;
  await this.save();
  return this;
};

cartSchema.methods.applyCoupon = async function(couponCode) {
  // In production, validate coupon from database
  // This is a simplified version
  const coupon = {
    code: couponCode,
    discount: 10,
    type: 'percentage'
  };
  
  this.coupon = coupon;
  await this.save();
  return this;
};

cartSchema.methods.removeCoupon = async function() {
  this.coupon = null;
  await this.save();
  return this;
};

cartSchema.methods.updateShipping = async function(method, cost) {
  this.shippingMethod = method;
  this.shippingCost = cost || 0;
  await this.save();
  return this;
};

// Static methods
cartSchema.statics.getCartByUserId = async function(userId) {
  let cart = await this.findOne({ user: userId })
    .populate({
      path: 'items.product',
      select: 'name slug images price stock status',
      match: { status: 'published' }
    })
    .populate('items.vendor', 'name vendorProfile.storeName');
  
  if (!cart) {
    cart = await this.create({ user: userId, items: [] });
  }
  
  // Remove items with deleted products
  const validItems = cart.items.filter(item => item.product);
  if (validItems.length !== cart.items.length) {
    cart.items = validItems;
    await cart.save();
  }
  
  return cart;
};

cartSchema.statics.createOrderFromCart = async function(userId, orderData) {
  const cart = await this.getCartByUserId(userId);
  
  if (cart.items.length === 0) {
    throw new Error('Cart is empty');
  }
  
  // Validate stock
  for (const item of cart.items) {
    if (!item.product) {
      throw new Error(`Product ${item.product?._id} not found`);
    }
    
    if (item.product.stock < item.quantity) {
      throw new Error(`Insufficient stock for ${item.product.name}`);
    }
  }
  
  // Create order
  const Order = mongoose.model('Order');
  const orderItems = cart.items.map(item => ({
    product: item.product._id,
    variant: item.variant,
    name: item.product.name,
    image: item.product.images?.[0]?.url,
    price: item.price,
    quantity: item.quantity,
    total: item.total,
    vendor: item.vendor
  }));
  
  const order = new Order({
    user: userId,
    items: orderItems,
    subtotal: cart.subtotal,
    discount: cart.discountAmount,
    tax: cart.taxAmount,
    shipping: cart.shippingCost,
    totalAmount: cart.totalAmount,
    paymentMethod: orderData.paymentMethod,
    shippingAddress: orderData.shippingAddress,
    billingAddress: orderData.billingAddress || orderData.shippingAddress,
    shippingMethod: cart.shippingMethod,
    coupon: cart.coupon,
    notes: cart.notes,
    ipAddress: orderData.ipAddress,
    userAgent: orderData.userAgent
  });
  
  await order.save();
  
  // Clear cart
  await cart.clearCart();
  
  return order;
};

const Cart = mongoose.model('Cart', cartSchema);

module.exports = Cart;