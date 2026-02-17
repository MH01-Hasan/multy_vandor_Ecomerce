const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order').default;
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');

// @desc    Get reviews for a product
// @route   GET /api/products/:productId/reviews
// @access  Public
const getProductReviews = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  const { 
    page = 1, 
    limit = 10, 
    rating, 
    sortBy = 'helpful', 
    sortOrder = 'desc',
    includePending = false 
  } = req.query;

  // Check if product exists
  const product = await Product.findById(productId);
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }

  const options = {
    page: parseInt(page),
    limit: parseInt(limit),
    rating: rating ? parseInt(rating) : undefined,
    sortBy,
    sortOrder,
    includePending: includePending === 'true'
  };

  const result = await Review.getProductReviews(productId, options);

  res.json({
    success: true,
    data: result
  });
});

// @desc    Get single review
// @route   GET /api/reviews/:id
// @access  Public
const getReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id)
    .populate('user', 'name avatar')
    .populate('product', 'name images')
    .populate('vendorResponse.vendor', 'name vendorProfile.storeName');

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  // Only show approved reviews to non-owners/non-admins
  if (review.status !== 'approved' && 
      (!req.user || 
       (req.user._id.toString() !== review.user.toString() && 
        req.user.role !== 'admin'))) {
    res.status(404);
    throw new Error('Review not found');
  }

  res.json({
    success: true,
    data: review
  });
});

// @desc    Create a review
// @route   POST /api/orders/:orderId/reviews
// @access  Private/User
const createReview = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { productId, rating, title, comment, images, pros, cons, isRecommended } = req.body;

  // Check if order exists and belongs to user
  const order = await Order.findOne({
    _id: orderId,
    user: req.user._id,
    status: 'delivered'
  });

  if (!order) {
    res.status(404);
    throw new Error('Order not found or not eligible for review');
  }

  // Check if product exists in order
  const orderItem = order.items.find(item => 
    item.product.toString() === productId
  );

  if (!orderItem) {
    res.status(400);
    throw new Error('Product not found in this order');
  }

  // Check if user already reviewed this product
  const existingReview = await Review.findOne({
    product: productId,
    user: req.user._id,
    order: orderId
  });

  if (existingReview) {
    res.status(400);
    throw new Error('You have already reviewed this product from this order');
  }

  // Create review
  const review = await Review.create({
    product: productId,
    user: req.user._id,
    order: orderId,
    rating,
    title,
    comment,
    images: images || [],
    pros: pros || [],
    cons: cons || [],
    isRecommended: isRecommended !== undefined ? isRecommended : rating >= 4,
    verifiedPurchase: true,
    status: 'pending' // Reviews need moderation by default
  });

  // Populate user info
  await review.populate('user', 'name avatar');

  res.status(201).json({
    success: true,
    message: 'Review submitted successfully. It will be visible after moderation.',
    data: review
  });
});

// @desc    Update a review
// @route   PUT /api/reviews/:id
// @access  Private/User
const updateReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  // Check if user owns the review or is admin
  if (review.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    res.status(403);
    throw new Error('Not authorized to update this review');
  }

  // Only allow updating certain fields
  const { title, comment, images, pros, cons, isRecommended } = req.body;
  
  if (title !== undefined) review.title = title;
  if (comment !== undefined) review.comment = comment;
  if (images !== undefined) review.images = images;
  if (pros !== undefined) review.pros = pros;
  if (cons !== undefined) review.cons = cons;
  if (isRecommended !== undefined) review.isRecommended = isRecommended;

  // Reset status to pending if user updates the review (for re-moderation)
  if (req.user.role !== 'admin') {
    review.status = 'pending';
    review.moderationNotes = undefined;
    review.moderatedBy = undefined;
    review.moderatedAt = undefined;
  }

  await review.save();

  res.json({
    success: true,
    message: 'Review updated successfully',
    data: review
  });
});

// @desc    Delete a review
// @route   DELETE /api/reviews/:id
// @access  Private/User/Admin
const deleteReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  // Check if user owns the review or is admin
  if (review.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    res.status(403);
    throw new Error('Not authorized to delete this review');
  }

  await review.deleteOne();

  res.json({
    success: true,
    message: 'Review deleted successfully'
  });
});

// @desc    Mark review as helpful
// @route   POST /api/reviews/:id/helpful
// @access  Private
const markHelpful = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  if (review.status !== 'approved') {
    res.status(400);
    throw new Error('Cannot rate an unapproved review');
  }

  await review.markHelpful(req.user._id);

  res.json({
    success: true,
    message: 'Review marked as helpful',
    data: { helpful: review.helpful, notHelpful: review.notHelpful }
  });
});

// @desc    Mark review as not helpful
// @route   POST /api/reviews/:id/not-helpful
// @access  Private
const markNotHelpful = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  if (review.status !== 'approved') {
    res.status(400);
    throw new Error('Cannot rate an unapproved review');
  }

  await review.markNotHelpful(req.user._id);

  res.json({
    success: true,
    message: 'Review marked as not helpful',
    data: { helpful: review.helpful, notHelpful: review.notHelpful }
  });
});

// @desc    Report a review
// @route   POST /api/reviews/:id/report
// @access  Private
const reportReview = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  if (review.user.toString() === req.user._id.toString()) {
    res.status(400);
    throw new Error('You cannot report your own review');
  }

  await review.addReport(req.user._id, reason);

  res.json({
    success: true,
    message: 'Review reported successfully',
    data: { reportCount: review.reportCount }
  });
});

// @desc    Get user's reviews
// @route   GET /api/users/me/reviews
// @access  Private/User
const getMyReviews = asyncHandler(async (req, res) => {
  const { page = 1, limit = 10, status } = req.query;

  const options = {
    page: parseInt(page),
    limit: parseInt(limit),
    status
  };

  const result = await Review.getUserReviews(req.user._id, options);

  res.json({
    success: true,
    data: result
  });
});

// @desc    Get vendor's product reviews
// @route   GET /api/vendors/me/reviews
// @access  Private/Vendor
const getVendorReviews = asyncHandler(async (req, res) => {
  const { page = 1, limit = 10 } = req.query;

  const options = {
    page: parseInt(page),
    limit: parseInt(limit)
  };

  const result = await Review.getVendorReviews(req.user._id, options);

  res.json({
    success: true,
    data: result
  });
});

// @desc    Add vendor response to review
// @route   POST /api/reviews/:id/vendor-response
// @access  Private/Vendor
const addVendorResponse = asyncHandler(async (req, res) => {
  const { comment } = req.body;
  const review = await Review.findById(req.params.id)
    .populate('product');

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  // Check if vendor owns the product
  const product = await Product.findById(review.product);
  if (!product || product.vendor.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Not authorized to respond to this review');
  }

  // Check if review is approved
  if (review.status !== 'approved') {
    res.status(400);
    throw new Error('Can only respond to approved reviews');
  }

  // Check if already responded
  if (review.vendorResponse && review.vendorResponse.comment) {
    res.status(400);
    throw new Error('You have already responded to this review');
  }

  await review.addVendorResponse(req.user._id, comment);

  const updatedReview = await Review.findById(review._id)
    .populate('vendorResponse.vendor', 'name vendorProfile.storeName');

  res.json({
    success: true,
    message: 'Response added successfully',
    data: updatedReview
  });
});

// @desc    Update vendor response
// @route   PUT /api/reviews/:id/vendor-response
// @access  Private/Vendor
const updateVendorResponse = asyncHandler(async (req, res) => {
  const { comment } = req.body;
  const review = await Review.findById(req.params.id)
    .populate('product');

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  // Check if vendor owns the product
  const product = await Product.findById(review.product);
  if (!product || product.vendor.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Not authorized to update response');
  }

  // Check if has response
  if (!review.vendorResponse || !review.vendorResponse.comment) {
    res.status(400);
    throw new Error('No response to update');
  }

  review.vendorResponse.comment = comment;
  review.vendorResponse.respondedAt = new Date();
  await review.save();

  const updatedReview = await Review.findById(review._id)
    .populate('vendorResponse.vendor', 'name vendorProfile.storeName');

  res.json({
    success: true,
    message: 'Response updated successfully',
    data: updatedReview
  });
});

// @desc    Delete vendor response
// @route   DELETE /api/reviews/:id/vendor-response
// @access  Private/Vendor/Admin
const deleteVendorResponse = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id)
    .populate('product');

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  // Check if vendor owns the product or is admin
  const product = await Product.findById(review.product);
  if ((!product || product.vendor.toString() !== req.user._id.toString()) && 
      req.user.role !== 'admin') {
    res.status(403);
    throw new Error('Not authorized to delete response');
  }

  review.vendorResponse = undefined;
  await review.save();

  res.json({
    success: true,
    message: 'Response deleted successfully'
  });
});

// @desc    Get all reviews (Admin)
// @route   GET /api/reviews
// @access  Private/Admin
const getAllReviews = asyncHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    status, 
    rating, 
    productId, 
    userId, 
    sortBy = 'createdAt',
    sortOrder = 'desc' 
  } = req.query;

  const skip = (page - 1) * limit;
  
  const filter = {};
  if (status) filter.status = status;
  if (rating) filter.rating = parseInt(rating);
  if (productId) filter.product = productId;
  if (userId) filter.user = userId;

  let sort = {};
  if (sortBy === 'helpful') {
    sort.helpful = sortOrder === 'asc' ? 1 : -1;
  } else if (sortBy === 'rating') {
    sort.rating = sortOrder === 'asc' ? 1 : -1;
  } else if (sortBy === 'reportCount') {
    sort.reportCount = sortOrder === 'asc' ? 1 : -1;
  } else {
    sort.createdAt = sortOrder === 'asc' ? 1 : -1;
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate('user', 'name email')
      .populate('product', 'name')
      .populate('moderatedBy', 'name')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Review.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: {
      reviews,
      total,
      pages: Math.ceil(total / limit),
      page: parseInt(page),
      limit: parseInt(limit)
    }
  });
});

// @desc    Moderate review (Admin)
// @route   PUT /api/reviews/:id/moderate
// @access  Private/Admin
const moderateReview = asyncHandler(async (req, res) => {
  const { status, moderationNotes } = req.body;

  if (!['approved', 'rejected'].includes(status)) {
    res.status(400);
    throw new Error('Invalid status. Must be "approved" or "rejected"');
  }

  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error('Review not found');
  }

  review.status = status;
  review.moderationNotes = moderationNotes;
  review.moderatedBy = req.user._id;
  review.moderatedAt = new Date();

  await review.save();

  // If approved, update product rating
  if (status === 'approved') {
    const product = await Product.findById(review.product);
    if (product) {
      await product.updateRating();
    }
  }

  res.json({
    success: true,
    message: `Review ${status} successfully`,
    data: review
  });
});

// @desc    Get review statistics
// @route   GET /api/reviews/stats/overview
// @access  Private/Admin
const getReviewStats = asyncHandler(async (req, res) => {
  const [totalReviews, pendingReviews, approvedReviews, reportedReviews] = await Promise.all([
    Review.countDocuments(),
    Review.countDocuments({ status: 'pending' }),
    Review.countDocuments({ status: 'approved' }),
    Review.countDocuments({ reportCount: { $gt: 0 } })
  ]);

  // Rating distribution
  const ratingDistribution = await Review.aggregate([
    { $match: { status: 'approved' } },
    { $group: {
        _id: '$rating',
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: -1 } }
  ]);

  // Recent reviews
  const recentReviews = await Review.find({ status: 'approved' })
    .sort('-createdAt')
    .limit(5)
    .populate('user', 'name')
    .populate('product', 'name');

  // Most helpful reviews
  const mostHelpful = await Review.find({ status: 'approved' })
    .sort('-helpful')
    .limit(5)
    .populate('user', 'name')
    .populate('product', 'name');

  res.json({
    success: true,
    data: {
      totalReviews,
      pendingReviews,
      approvedReviews,
      reportedReviews,
      ratingDistribution,
      recentReviews,
      mostHelpful
    }
  });
});

// @desc    Get product review summary
// @route   GET /api/products/:productId/reviews/summary
// @access  Public
const getProductReviewSummary = asyncHandler(async (req, res) => {
  const { productId } = req.params;

  const product = await Product.findById(productId);
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }

  const ratingStats = await Review.getAverageRating(productId);

  // Get rating distribution
  const ratingDistribution = await Review.aggregate([
    { $match: { product: new mongoose.Types.ObjectId(productId), status: 'approved' } },
    { $group: {
        _id: '$rating',
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: -1 } }
  ]);

  // Get total review count
  const totalReviews = await Review.countDocuments({
    product: productId,
    status: 'approved'
  });

  // Get recent reviews count
  const recentReviewsCount = await Review.countDocuments({
    product: productId,
    status: 'approved',
    createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } // Last 30 days
  });

  // Get reviews with vendor responses
  const reviewsWithResponse = await Review.countDocuments({
    product: productId,
    status: 'approved',
    'vendorResponse.comment': { $exists: true, $ne: '' }
  });

  res.json({
    success: true,
    data: {
      ...ratingStats,
      ratingDistribution,
      totalReviews,
      recentReviewsCount,
      reviewsWithResponse,
      product: {
        name: product.name,
        _id: product._id
      }
    }
  });
});

module.exports = {
  getProductReviews,
  getReview,
  createReview,
  updateReview,
  deleteReview,
  markHelpful,
  markNotHelpful,
  reportReview,
  getMyReviews,
  getVendorReviews,
  addVendorResponse,
  updateVendorResponse,
  deleteVendorResponse,
  getAllReviews,
  moderateReview,
  getReviewStats,
  getProductReviewSummary
};