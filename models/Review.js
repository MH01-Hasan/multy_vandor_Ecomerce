const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
    index: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    required: true,
    index: true
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
    index: true
  },
  title: {
    type: String,
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  comment: {
    type: String,
    trim: true,
    maxlength: [2000, 'Comment cannot exceed 2000 characters']
  },
  images: [{
    url: String,
    publicId: String,
    caption: String
  }],
  pros: [{
    type: String,
    trim: true,
    maxlength: 100
  }],
  cons: [{
    type: String,
    trim: true,
    maxlength: 100
  }],
  helpful: {
    type: Number,
    default: 0
  },
  notHelpful: {
    type: Number,
    default: 0
  },
  verifiedPurchase: {
    type: Boolean,
    default: false
  },
  isRecommended: {
    type: Boolean,
    default: true
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true
  },
  moderationNotes: String,
  moderatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  moderatedAt: Date,
  vendorResponse: {
    comment: String,
    respondedAt: Date,
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  reportCount: {
    type: Number,
    default: 0
  },
  reportedBy: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    reason: String,
    reportedAt: {
      type: Date,
      default: Date.now
    }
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

// Compound index for unique review per product per user
reviewSchema.index({ product: 1, user: 1 }, { unique: true });
reviewSchema.index({ product: 1, rating: 1 });
reviewSchema.index({ product: 1, status: 1 });
reviewSchema.index({ user: 1, createdAt: -1 });
reviewSchema.index({ helpful: -1 });
reviewSchema.index({ createdAt: -1 });

// Virtual for product name
reviewSchema.virtual('productName', {
  ref: 'Product',
  localField: 'product',
  foreignField: '_id',
  justOne: true,
  options: { select: 'name' }
});

// Virtual for user name
reviewSchema.virtual('userName', {
  ref: 'User',
  localField: 'user',
  foreignField: '_id',
  justOne: true,
  options: { select: 'name avatar' }
});

// Virtual for average rating
reviewSchema.virtual('ratingText').get(function() {
  const ratings = {
    1: 'Poor',
    2: 'Fair',
    3: 'Good',
    4: 'Very Good',
    5: 'Excellent'
  };
  return ratings[this.rating] || 'Unknown';
});

// Methods
reviewSchema.methods.markHelpful = async function(userId) {
  // Check if user already marked helpful
  const existingHelpful = this.helpfulBy?.includes(userId);
  
  if (!existingHelpful) {
    this.helpful += 1;
    if (!this.helpfulBy) this.helpfulBy = [];
    this.helpfulBy.push(userId);
    await this.save();
  }
  
  return this;
};

reviewSchema.methods.markNotHelpful = async function(userId) {
  // Check if user already marked not helpful
  const existingNotHelpful = this.notHelpfulBy?.includes(userId);
  
  if (!existingNotHelpful) {
    this.notHelpful += 1;
    if (!this.notHelpfulBy) this.notHelpfulBy = [];
    this.notHelpfulBy.push(userId);
    await this.save();
  }
  
  return this;
};

reviewSchema.methods.addReport = async function(userId, reason) {
  // Check if user already reported
  const alreadyReported = this.reportedBy.some(report => 
    report.user.toString() === userId.toString()
  );
  
  if (!alreadyReported) {
    this.reportedBy.push({
      user: userId,
      reason: reason
    });
    this.reportCount += 1;
    await this.save();
  }
  
  return this;
};

reviewSchema.methods.addVendorResponse = async function(vendorId, comment) {
  this.vendorResponse = {
    comment: comment,
    respondedAt: new Date(),
    vendor: vendorId
  };
  await this.save();
  return this;
};

// Static methods
reviewSchema.statics.getProductReviews = async function(productId, options = {}) {
  const { 
    page = 1, 
    limit = 10, 
    rating, 
    sortBy = 'helpful',
    sortOrder = 'desc',
    includePending = false 
  } = options;
  
  const skip = (page - 1) * limit;
  
  const filter = { 
    product: productId,
    status: includePending ? { $in: ['approved', 'pending'] } : 'approved'
  };
  
  if (rating) {
    filter.rating = rating;
  }
  
  let sort = {};
  if (sortBy === 'helpful') {
    sort.helpful = sortOrder === 'asc' ? 1 : -1;
  } else if (sortBy === 'rating') {
    sort.rating = sortOrder === 'asc' ? 1 : -1;
  } else {
    sort.createdAt = sortOrder === 'asc' ? 1 : -1;
  }
  
  const [reviews, total] = await Promise.all([
    this.find(filter)
      .populate('user', 'name avatar')
      .populate('vendorResponse.vendor', 'name vendorProfile.storeName')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter)
  ]);
  
  // Calculate rating distribution
  const ratingDistribution = await this.aggregate([
    { $match: { product: productId, status: 'approved' } },
    { $group: {
        _id: '$rating',
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: -1 } }
  ]);
  
  const distribution = Array(5).fill(0).map((_, index) => ({
    rating: 5 - index,
    count: 0,
    percentage: 0
  }));
  
  ratingDistribution.forEach(item => {
    const index = 5 - item._id;
    if (index >= 0 && index < 5) {
      distribution[index].count = item.count;
      distribution[index].percentage = total > 0 ? Math.round((item.count / total) * 100) : 0;
    }
  });
  
  return {
    reviews,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit,
    ratingDistribution: distribution,
    averageRating: await this.getAverageRating(productId)
  };
};

reviewSchema.statics.getAverageRating = async function(productId) {
  const result = await this.aggregate([
    { $match: { product: productId, status: 'approved' } },
    { $group: {
        _id: '$product',
        averageRating: { $avg: '$rating' },
        reviewCount: { $sum: 1 }
      }
    }
  ]);
  
  if (result.length > 0) {
    return {
      averageRating: parseFloat(result[0].averageRating.toFixed(1)),
      reviewCount: result[0].reviewCount
    };
  }
  
  return {
    averageRating: 0,
    reviewCount: 0
  };
};

reviewSchema.statics.getUserReviews = async function(userId, options = {}) {
  const { page = 1, limit = 10, status } = options;
  const skip = (page - 1) * limit;
  
  const filter = { user: userId };
  if (status) filter.status = status;
  
  const [reviews, total] = await Promise.all([
    this.find(filter)
      .populate('product', 'name slug images')
      .populate('vendorResponse.vendor', 'name vendorProfile.storeName')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter)
  ]);
  
  return {
    reviews,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

reviewSchema.statics.getVendorReviews = async function(vendorId, options = {}) {
  const { page = 1, limit = 10 } = options;
  const skip = (page - 1) * limit;
  
  const reviews = await this.aggregate([
    {
      $lookup: {
        from: 'products',
        localField: 'product',
        foreignField: '_id',
        as: 'productInfo'
      }
    },
    { $unwind: '$productInfo' },
    { $match: { 'productInfo.vendor': vendorId } },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'userInfo'
      }
    },
    { $unwind: '$userInfo' },
    { $match: { status: 'approved' } },
    { $sort: { createdAt: -1 } },
    { $skip: skip },
    { $limit: limit },
    {
      $project: {
        rating: 1,
        title: 1,
        comment: 1,
        images: 1,
        helpful: 1,
        createdAt: 1,
        'userInfo.name': 1,
        'userInfo.avatar': 1,
        'productInfo.name': 1,
        'productInfo.images': 1
      }
    }
  ]);
  
  const total = await this.aggregate([
    {
      $lookup: {
        from: 'products',
        localField: 'product',
        foreignField: '_id',
        as: 'productInfo'
      }
    },
    { $unwind: '$productInfo' },
    { $match: { 'productInfo.vendor': vendorId, status: 'approved' } },
    { $count: 'total' }
  ]);
  
  return {
    reviews,
    total: total[0]?.total || 0,
    pages: Math.ceil((total[0]?.total || 0) / limit),
    page,
    limit
  };
};

// Update product rating when review is saved
reviewSchema.post('save', async function(doc) {
  if (doc.status === 'approved') {
    const Product = mongoose.model('Product');
    const product = await Product.findById(doc.product);
    
    if (product) {
      await product.updateRating();
    }
  }
});

// Update product rating when review is deleted
reviewSchema.post('findOneAndDelete', async function(doc) {
  if (doc && doc.status === 'approved') {
    const Product = mongoose.model('Product');
    const product = await Product.findById(doc.product);
    
    if (product) {
      await product.updateRating();
    }
  }
});

const Review = mongoose.model('Review', reviewSchema);

module.exports = Review;