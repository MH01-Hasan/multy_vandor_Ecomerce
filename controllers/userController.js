const User = require('../models/User');
const Cart = require('../models/Cart');
const Order = require('../models/Order').default;
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const { generateToken, generateRefreshToken } = require('../middleware/authMiddleware');
const { sendEmail } = require('../utils/emailService');
const { AppError, catchAsync } = require('../middleware/errorMiddleware');
const crypto = require('crypto');

// @desc    Register user
// @route   POST /api/v1/auth/register
// @access  Public
exports.register = catchAsync(async (req, res, next) => {
  const { name, email, password, phone } = req.body;

  // Check if user already exists
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return next(new AppError('User already exists with this email', 400));
  }

  // Create user
  const user = await User.create({
    name,
    email,
    password,
    phone
  });

  // Generate verification token
  const verificationToken = user.createEmailVerificationToken();
  await user.save({ validateBeforeSave: false });

  // Send verification email
  const verificationUrl = `${process.env.CLIENT_URL}/verify-email?token=${verificationToken}`;
  
  await sendEmail({
    to: user.email,
    template: 'welcome',
    context: {
      name: user.name,
      verificationUrl
    }
  });

  // Generate tokens
  const token = generateToken(user._id, user.role);
  const refreshToken = generateRefreshToken(user._id);

  // Create cart for user
  await Cart.create({ user: user._id });

  // Remove password from output
  user.password = undefined;

  res.status(201).json({
    success: true,
    message: 'Registration successful. Please check your email for verification.',
    data: {
      user,
      token,
      refreshToken
    }
  });
});

// @desc    Login user
// @route   POST /api/v1/auth/login
// @access  Public
exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  // Check if email and password exist
  if (!email || !password) {
    return next(new AppError('Please provide email and password', 400));
  }

  // Check if user exists and password is correct
  const user = await User.findOne({ email }).select('+password');
  
  if (!user || !(await user.comparePassword(password))) {
    return next(new AppError('Incorrect email or password', 401));
  }

  // Check if account is active
  if (!user.isActive) {
    return next(new AppError('Your account has been deactivated', 403));
  }

  // Check if user is locked
  if (user.isLocked) {
    return next(new AppError('Account is temporarily locked. Please try again later.', 423));
  }

  // Reset login attempts on successful login
  await user.resetLoginAttempts();

  // Generate tokens
  const token = generateToken(user._id, user.role);
  const refreshToken = generateRefreshToken(user._id);

  // Update last login
  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });

  // Remove password from output
  user.password = undefined;

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      user,
      token,
      refreshToken
    }
  });
});

// @desc    Get current user profile
// @route   GET /api/v1/auth/me
// @access  Private
exports.getMe = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user._id)
    .populate('favorites', 'name slug images price')
    .populate('wishlist', 'name slug images price');

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Update user profile
// @route   PUT /api/v1/auth/update-profile
// @access  Private
exports.updateProfile = catchAsync(async (req, res, next) => {
  const { name, phone, address, avatar } = req.body;

  const updateData = {};
  if (name) updateData.name = name;
  if (phone) updateData.phone = phone;
  if (address) updateData.address = address;
  if (avatar) updateData.avatar = avatar;

  const user = await User.findByIdAndUpdate(
    req.user._id,
    updateData,
    {
      new: true,
      runValidators: true
    }
  );

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: user
  });
});

// @desc    Change password
// @route   PUT /api/v1/auth/change-password
// @access  Private
exports.changePassword = catchAsync(async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;

  // Get user with password
  const user = await User.findById(req.user._id).select('+password');

  // Check current password
  if (!(await user.comparePassword(currentPassword))) {
    return next(new AppError('Current password is incorrect', 401));
  }

  // Update password
  user.password = newPassword;
  await user.save();

  // Send email notification
  await sendEmail({
    to: user.email,
    template: 'passwordChanged',
    context: {
      name: user.name
    }
  });

  res.status(200).json({
    success: true,
    message: 'Password changed successfully'
  });
});

// @desc    Forgot password
// @route   POST /api/v1/auth/forgot-password
// @access  Public
exports.forgotPassword = catchAsync(async (req, res, next) => {
  const { email } = req.body;

  // Get user
  const user = await User.findOne({ email });
  if (!user) {
    return next(new AppError('No user found with this email', 404));
  }

  // Generate reset token
  const resetToken = user.createPasswordResetToken();
  await user.save({ validateBeforeSave: false });

  // Send reset email
  const resetUrl = `${process.env.CLIENT_URL}/reset-password?token=${resetToken}`;
  
  await sendEmail({
    to: user.email,
    template: 'passwordReset',
    context: {
      name: user.name,
      resetLink: resetUrl
    }
  });

  res.status(200).json({
    success: true,
    message: 'Password reset link sent to email'
  });
});

// @desc    Reset password
// @route   PUT /api/v1/auth/reset-password
// @access  Public
exports.resetPassword = catchAsync(async (req, res, next) => {
  const { token, password } = req.body;

  // Hash token
  const hashedToken = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  // Find user by token
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() }
  });

  if (!user) {
    return next(new AppError('Token is invalid or has expired', 400));
  }

  // Update password
  user.password = password;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  // Send confirmation email
  await sendEmail({
    to: user.email,
    template: 'passwordResetSuccess',
    context: {
      name: user.name
    }
  });

  res.status(200).json({
    success: true,
    message: 'Password reset successful'
  });
});

// @desc    Verify email
// @route   GET /api/v1/auth/verify-email
// @access  Public
exports.verifyEmail = catchAsync(async (req, res, next) => {
  const { token } = req.query;

  // Hash token
  const hashedToken = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  // Find user by token
  const user = await User.findOne({
    emailVerificationToken: hashedToken,
    emailVerificationExpires: { $gt: Date.now() }
  });

  if (!user) {
    return next(new AppError('Token is invalid or has expired', 400));
  }

  // Mark email as verified
  user.isVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;
  await user.save();

  // Send welcome email
  await sendEmail({
    to: user.email,
    template: 'emailVerified',
    context: {
      name: user.name
    }
  });

  res.status(200).json({
    success: true,
    message: 'Email verified successfully'
  });
});

// @desc    Resend verification email
// @route   POST /api/v1/auth/resend-verification
// @access  Private
exports.resendVerification = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user._id);

  if (user.isVerified) {
    return next(new AppError('Email is already verified', 400));
  }

  // Generate new verification token
  const verificationToken = user.createEmailVerificationToken();
  await user.save({ validateBeforeSave: false });

  // Send verification email
  const verificationUrl = `${process.env.CLIENT_URL}/verify-email?token=${verificationToken}`;
  
  await sendEmail({
    to: user.email,
    template: 'verifyEmail',
    context: {
      name: user.name,
      verificationUrl
    }
  });

  res.status(200).json({
    success: true,
    message: 'Verification email sent'
  });
});

// @desc    Get user orders
// @route   GET /api/v1/auth/orders
// @access  Private
exports.getUserOrders = catchAsync(async (req, res, next) => {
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

// @desc    Get user reviews
// @route   GET /api/v1/auth/reviews
// @access  Private
exports.getUserReviews = catchAsync(async (req, res, next) => {
  const { page = 1, limit = 10 } = req.query;

  const reviews = await Review.getUserReviews(req.user._id, {
    page: parseInt(page),
    limit: parseInt(limit)
  });

  res.status(200).json({
    success: true,
    ...reviews
  });
});

// @desc    Add product to favorites
// @route   POST /api/v1/auth/favorites/:productId
// @access  Private
exports.addToFavorites = catchAsync(async (req, res, next) => {
  const { productId } = req.params;

  const user = await User.findById(req.user._id);
  
  // Check if already in favorites
  if (user.favorites.includes(productId)) {
    return next(new AppError('Product already in favorites', 400));
  }

  // Add to favorites
  user.favorites.push(productId);
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Product added to favorites'
  });
});

// @desc    Remove product from favorites
// @route   DELETE /api/v1/auth/favorites/:productId
// @access  Private
exports.removeFromFavorites = catchAsync(async (req, res, next) => {
  const { productId } = req.params;

  const user = await User.findById(req.user._id);
  
  // Remove from favorites
  user.favorites = user.favorites.filter(
    fav => fav.toString() !== productId
  );
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Product removed from favorites'
  });
});

// @desc    Get user favorites
// @route   GET /api/v1/auth/favorites
// @access  Private
exports.getFavorites = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user._id)
    .populate('favorites', 'name slug images price averageRating');

  res.status(200).json({
    success: true,
    data: user.favorites
  });
});

// @desc    Add product to wishlist
// @route   POST /api/v1/auth/wishlist/:productId
// @access  Private
exports.addToWishlist = catchAsync(async (req, res, next) => {
  const { productId } = req.params;

  const user = await User.findById(req.user._id);
  
  // Check if already in wishlist
  if (user.wishlist.includes(productId)) {
    return next(new AppError('Product already in wishlist', 400));
  }

  // Add to wishlist
  user.wishlist.push(productId);
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Product added to wishlist'
  });
});

// @desc    Remove product from wishlist
// @route   DELETE /api/v1/auth/wishlist/:productId
// @access  Private
exports.removeFromWishlist = catchAsync(async (req, res, next) => {
  const { productId } = req.params;

  const user = await User.findById(req.user._id);
  
  // Remove from wishlist
  user.wishlist = user.wishlist.filter(
    item => item.toString() !== productId
  );
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Product removed from wishlist'
  });
});

// @desc    Get user wishlist
// @route   GET /api/v1/auth/wishlist
// @access  Private
exports.getWishlist = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user._id)
    .populate('wishlist', 'name slug images price averageRating stock');

  res.status(200).json({
    success: true,
    data: user.wishlist
  });
});

// @desc    Get user notifications
// @route   GET /api/v1/auth/notifications
// @access  Private
exports.getNotifications = catchAsync(async (req, res, next) => {
  const { page = 1, limit = 20, unreadOnly } = req.query;

  const notifications = await Notification.getUserNotifications(req.user._id, {
    page: parseInt(page),
    limit: parseInt(limit),
    unreadOnly: unreadOnly === 'true'
  });

  res.status(200).json({
    success: true,
    ...notifications
  });
});

// @desc    Mark notification as read
// @route   PUT /api/v1/auth/notifications/:id/read
// @access  Private
exports.markNotificationRead = catchAsync(async (req, res, next) => {
  const notification = await Notification.findById(req.params.id);

  if (!notification) {
    return next(new AppError('Notification not found', 404));
  }

  if (notification.user.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to access this notification', 403));
  }

  await notification.markAsRead();

  res.status(200).json({
    success: true,
    message: 'Notification marked as read'
  });
});

// @desc    Mark all notifications as read
// @route   PUT /api/v1/auth/notifications/read-all
// @access  Private
exports.markAllNotificationsRead = catchAsync(async (req, res, next) => {
  const count = await Notification.markAllAsRead(req.user._id);

  res.status(200).json({
    success: true,
    message: `${count} notifications marked as read`
  });
});

// @desc    Delete notification
// @route   DELETE /api/v1/auth/notifications/:id
// @access  Private
exports.deleteNotification = catchAsync(async (req, res, next) => {
  const notification = await Notification.findById(req.params.id);

  if (!notification) {
    return next(new AppError('Notification not found', 404));
  }

  if (notification.user.toString() !== req.user._id.toString()) {
    return next(new AppError('Not authorized to delete this notification', 403));
  }

  await notification.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Notification deleted'
  });
});

// @desc    Update user preferences
// @route   PUT /api/v1/auth/preferences
// @access  Private
exports.updatePreferences = catchAsync(async (req, res, next) => {
  const { emailNotifications, pushNotifications, newsletter, language, currency } = req.body;

  const updateData = {};
  if (emailNotifications !== undefined) updateData['preferences.emailNotifications'] = emailNotifications;
  if (pushNotifications !== undefined) updateData['preferences.pushNotifications'] = pushNotifications;
  if (newsletter !== undefined) updateData['preferences.newsletter'] = newsletter;
  if (language) updateData['preferences.language'] = language;
  if (currency) updateData['preferences.currency'] = currency;

  const user = await User.findByIdAndUpdate(
    req.user._id,
    updateData,
    { new: true }
  );

  res.status(200).json({
    success: true,
    message: 'Preferences updated successfully',
    data: user.preferences
  });
});

// @desc    Refresh token
// @route   POST /api/v1/auth/refresh-token
// @access  Public
exports.refreshToken = catchAsync(async (req, res, next) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    return next(new AppError('Refresh token is required', 400));
  }

  try {
    // Verify refresh token
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    
    // Find user
    const user = await User.findById(decoded.userId);
    if (!user) {
      return next(new AppError('User not found', 404));
    }

    // Generate new tokens
    const newToken = generateToken(user._id, user.role);
    const newRefreshToken = generateRefreshToken(user._id);

    res.status(200).json({
      success: true,
      data: {
        token: newToken,
        refreshToken: newRefreshToken
      }
    });
  } catch (error) {
    return next(new AppError('Invalid refresh token', 401));
  }
});

// @desc    Deactivate account
// @route   PUT /api/v1/auth/deactivate
// @access  Private
exports.deactivateAccount = catchAsync(async (req, res, next) => {
  const { reason } = req.body;

  const user = await User.findById(req.user._id);
  user.isActive = false;
  user.metadata = user.metadata || new Map();
  user.metadata.set('deactivationReason', reason);
  user.metadata.set('deactivatedAt', new Date().toISOString());
  
  await user.save();

  // Send notification email
  await sendEmail({
    to: user.email,
    template: 'accountDeactivated',
    context: {
      name: user.name,
      reason: reason || 'No reason provided'
    }
  });

  res.status(200).json({
    success: true,
    message: 'Account deactivated successfully'
  });
});