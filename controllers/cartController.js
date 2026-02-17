const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { AppError, catchAsync } = require('../middleware/errorMiddleware');

// @desc    Get cart
// @route   GET /api/v1/cart
// @access  Private
exports.getCart = catchAsync(async (req, res, next) => {
  const cart = await Cart.getCartByUserId(req.user._id);

  res.status(200).json({
    success: true,
    data: cart
  });
});

// @desc    Add item to cart
// @route   POST /api/v1/cart/items
// @access  Private
exports.addToCart = catchAsync(async (req, res, next) => {
  const { productId, quantity = 1, variant } = req.body;

  if (!productId) {
    return next(new AppError('Product ID is required', 400));
  }

  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Add item to cart
  await cart.addItem(productId, quantity, variant);

  res.status(200).json({
    success: true,
    message: 'Item added to cart',
    data: cart
  });
});

// @desc    Update cart item
// @route   PUT /api/v1/cart/items/:itemId
// @access  Private
exports.updateCartItem = catchAsync(async (req, res, next) => {
  const { quantity } = req.body;

  if (!quantity || quantity < 1) {
    return next(new AppError('Valid quantity is required', 400));
  }

  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Update item
  await cart.updateItem(req.params.itemId, quantity);

  res.status(200).json({
    success: true,
    message: 'Cart item updated',
    data: cart
  });
});

// @desc    Remove item from cart
// @route   DELETE /api/v1/cart/items/:itemId
// @access  Private
exports.removeFromCart = catchAsync(async (req, res, next) => {
  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Remove item
  await cart.removeItem(req.params.itemId);

  res.status(200).json({
    success: true,
    message: 'Item removed from cart',
    data: cart
  });
});

// @desc    Clear cart
// @route   DELETE /api/v1/cart
// @access  Private
exports.clearCart = catchAsync(async (req, res, next) => {
  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Clear cart
  await cart.clearCart();

  res.status(200).json({
    success: true,
    message: 'Cart cleared',
    data: cart
  });
});

// @desc    Apply coupon
// @route   POST /api/v1/cart/coupon
// @access  Private
exports.applyCoupon = catchAsync(async (req, res, next) => {
  const { code } = req.body;

  if (!code) {
    return next(new AppError('Coupon code is required', 400));
  }

  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Apply coupon (in production, validate coupon from database)
  await cart.applyCoupon(code);

  res.status(200).json({
    success: true,
    message: 'Coupon applied successfully',
    data: {
      discount: cart.discountAmount,
      total: cart.totalAmount
    }
  });
});

// @desc    Remove coupon
// @route   DELETE /api/v1/cart/coupon
// @access  Private
exports.removeCoupon = catchAsync(async (req, res, next) => {
  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Remove coupon
  await cart.removeCoupon();

  res.status(200).json({
    success: true,
    message: 'Coupon removed',
    data: cart
  });
});

// @desc    Update shipping method
// @route   PUT /api/v1/cart/shipping
// @access  Private
exports.updateShipping = catchAsync(async (req, res, next) => {
  const { method, cost } = req.body;

  if (!method) {
    return next(new AppError('Shipping method is required', 400));
  }

  const validMethods = ['standard', 'express', 'overnight'];
  if (!validMethods.includes(method)) {
    return next(new AppError('Invalid shipping method', 400));
  }

  // Get cart
  const cart = await Cart.getCartByUserId(req.user._id);

  // Update shipping
  await cart.updateShipping(method, cost);

  res.status(200).json({
    success: true,
    message: 'Shipping method updated',
    data: cart
  });
});

// @desc    Get cart summary
// @route   GET /api/v1/cart/summary
// @access  Private
exports.getCartSummary = catchAsync(async (req, res, next) => {
  const cart = await Cart.getCartByUserId(req.user._id);

  const summary = {
    itemCount: cart.itemCount,
    vendorCount: cart.vendorCount,
    subtotal: cart.subtotal,
    discount: cart.discountAmount,
    tax: cart.taxAmount,
    shipping: cart.shippingCost,
    total: cart.totalAmount,
    items: cart.items.map(item => ({
      product: item.product,
      name: item.product?.name,
      image: item.product?.images?.[0]?.url,
      price: item.price,
      quantity: item.quantity,
      total: item.total,
      vendor: item.vendor
    }))
  };

  res.status(200).json({
    success: true,
    data: summary
  });
});

// @desc    Merge guest cart with user cart
// @route   POST /api/v1/cart/merge
// @access  Private
exports.mergeCart = catchAsync(async (req, res, next) => {
  const { guestItems } = req.body;

  if (!guestItems || !Array.isArray(guestItems)) {
    return next(new AppError('Guest cart items are required', 400));
  }

  // Get user cart
  const userCart = await Cart.getCartByUserId(req.user._id);

  // Merge guest items
  for (const guestItem of guestItems) {
    try {
      await userCart.addItem(
        guestItem.product,
        guestItem.quantity,
        guestItem.variant
      );
    } catch (error) {
      console.error('Error merging item:', error.message);
      // Continue with other items
    }
  }

  res.status(200).json({
    success: true,
    message: 'Cart merged successfully',
    data: userCart
  });
});

// @desc    Validate cart
// @route   GET /api/v1/cart/validate
// @access  Private
exports.validateCart = catchAsync(async (req, res, next) => {
  const cart = await Cart.getCartByUserId(req.user._id);

  const validation = {
    isValid: true,
    issues: [],
    items: []
  };

  // Validate each item
  for (const item of cart.items) {
    const product = await Product.findById(item.product);
    
    if (!product) {
      validation.isValid = false;
      validation.issues.push(`Product "${item.product}" not found`);
      validation.items.push({
        product: item.product,
        valid: false,
        issues: ['Product not found']
      });
      continue;
    }

    const itemIssues = [];

    // Check if product is published
    if (product.status !== 'published') {
      validation.isValid = false;
      itemIssues.push(`Product "${product.name}" is not available`);
    }

    // Check stock
    let availableStock = product.stock;
    
    if (item.variant && product.variations) {
      const variation = product.variations.find(v => v.name === item.variant.name);
      if (variation) {
        const variantValue = variation.values.find(v => v.value === item.variant.value);
        if (variantValue) {
          availableStock = variantValue.stock || product.stock;
        }
      }
    }

    if (availableStock < item.quantity) {
      validation.isValid = false;
      itemIssues.push(`Only ${availableStock} items available in stock`);
    }

    validation.items.push({
      product: item.product,
      valid: itemIssues.length === 0,
      issues: itemIssues,
      availableStock,
      price: item.price,
      productPrice: product.price
    });
  }

  res.status(200).json({
    success: true,
    data: validation
  });
});