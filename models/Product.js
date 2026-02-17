const mongoose = require('mongoose');

const variationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  values: [{
    value: String,
    price: Number,
    stock: Number,
    sku: String,
    image: String
  }]
});

const attributeSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  value: {
    type: String,
    required: true
  }
});

const specificationSchema = new mongoose.Schema({
  key: String,
  value: String
});

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true,
    minlength: [3, 'Product name must be at least 3 characters'],
    maxlength: [200, 'Product name cannot exceed 200 characters']
  },
  slug: {
    type: String,
    unique: true,
    lowercase: true,
    index: true
  },
  description: {
    type: String,
    required: [true, 'Product description is required'],
    trim: true,
    minlength: [10, 'Description must be at least 10 characters'],
    maxlength: [5000, 'Description cannot exceed 5000 characters']
  },
  shortDescription: {
    type: String,
    trim: true,
    maxlength: [500, 'Short description cannot exceed 500 characters']
  },
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: [true, 'Category is required'],
    index: true
  },
  subcategory: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category'
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Vendor is required'],
    index: true
  },
  brand: {
    type: String,
    trim: true
  },
  sku: {
    type: String,
    unique: true,
    sparse: true,
    trim: true
  },
  price: {
    type: Number,
    required: [true, 'Price is required'],
    min: [0.01, 'Price must be greater than 0'],
    max: [1000000, 'Price cannot exceed 1,000,000']
  },
  comparePrice: {
    type: Number,
    min: 0,
    validate: {
      validator: function(value) {
        return !value || value > this.price;
      },
      message: 'Compare price must be greater than regular price'
    }
  },
  costPrice: {
    type: Number,
    min: 0
  },
  taxRate: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  stock: {
    type: Number,
    required: [true, 'Stock quantity is required'],
    min: [0, 'Stock cannot be negative'],
    default: 0
  },
  lowStockThreshold: {
    type: Number,
    min: 0,
    default: 10
  },
  weight: {
    type: Number,
    min: 0
  },
  dimensions: {
    length: Number,
    width: Number,
    height: Number
  },
  images: [{
    url: String,
    publicId: String,
    altText: String,
    isPrimary: {
      type: Boolean,
      default: false
    },
    order: {
      type: Number,
      default: 0
    }
  }],
  videos: [{
    url: String,
    type: {
      type: String,
      enum: ['youtube', 'vimeo', 'direct']
    },
    thumbnail: String
  }],
  attributes: [attributeSchema],
  specifications: [specificationSchema],
  variations: [variationSchema],
  tags: [{
    type: String,
    trim: true
  }],
  status: {
    type: String,
    enum: ['draft', 'published', 'out_of_stock', 'discontinued'],
    default: 'draft',
    index: true
  },
  featured: {
    type: Boolean,
    default: false,
    index: true
  },
  trending: {
    type: Boolean,
    default: false,
    index: true
  },
  bestSeller: {
    type: Boolean,
    default: false,
    index: true
  },
  newArrival: {
    type: Boolean,
    default: true,
    index: true
  },
  averageRating: {
    type: Number,
    min: 0,
    max: 5,
    default: 0,
    index: true
  },
  reviewCount: {
    type: Number,
    default: 0
  },
  viewCount: {
    type: Number,
    default: 0
  },
  purchaseCount: {
    type: Number,
    default: 0
  },
  wishlistCount: {
    type: Number,
    default: 0
  },
  returnPolicy: {
    type: String,
    enum: ['non_refundable', '7_days', '14_days', '30_days', '60_days'],
    default: '7_days'
  },
  warranty: {
    type: String,
    enum: ['no_warranty', '1_month', '3_months', '6_months', '1_year', '2_years', 'lifetime'],
    default: 'no_warranty'
  },
  shipping: {
    isFree: {
      type: Boolean,
      default: false
    },
    cost: {
      type: Number,
      min: 0,
      default: 0
    },
    weightBased: {
      type: Boolean,
      default: false
    },
    estimatedDelivery: {
      min: Number,
      max: Number,
      unit: {
        type: String,
        enum: ['days', 'weeks'],
        default: 'days'
      }
    }
  },
  seo: {
    title: String,
    description: String,
    keywords: [String],
    canonicalUrl: String
  },
  relatedProducts: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product'
  }],
  upsellProducts: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product'
  }],
  crossSellProducts: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product'
  }],
  downloads: [{
    name: String,
    url: String,
    type: String,
    size: Number
  }],
  metadata: {
    type: Map,
    of: String
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
productSchema.index({ slug: 1 }, { unique: true });
productSchema.index({ category: 1, status: 1 });
productSchema.index({ vendor: 1, status: 1 });
productSchema.index({ price: 1 });
productSchema.index({ averageRating: -1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ purchaseCount: -1 });
productSchema.index({ viewCount: -1 });
productSchema.index({ tags: 1 });
productSchema.index({ 'tags': 'text', 'name': 'text', 'description': 'text', 'shortDescription': 'text' });

// Virtual for discount percentage
productSchema.virtual('discountPercentage').get(function() {
  if (this.comparePrice && this.comparePrice > this.price) {
    return Math.round(((this.comparePrice - this.price) / this.comparePrice) * 100);
  }
  return 0;
});

// Virtual for price with tax
productSchema.virtual('priceWithTax').get(function() {
  return this.price + (this.price * this.taxRate / 100);
});

// Virtual for total stock (including variations)
productSchema.virtual('totalStock').get(function() {
  if (this.variations && this.variations.length > 0) {
    return this.variations.reduce((total, variation) => {
      return total + variation.values.reduce((sum, value) => sum + (value.stock || 0), 0);
    }, 0);
  }
  return this.stock;
});

// Virtual for isInStock
productSchema.virtual('isInStock').get(function() {
  return this.totalStock > 0;
});

// Virtual for isLowStock
productSchema.virtual('isLowStock').get(function() {
  return this.totalStock <= this.lowStockThreshold;
});

// Virtual for reviews
productSchema.virtual('reviews', {
  ref: 'Review',
  localField: '_id',
  foreignField: 'product',
  justOne: false
});

// Auto-generate slug from name
productSchema.pre('save', function(next) {
  if (!this.isModified('name')) return next();
  
  const baseSlug = this.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
    
  // Add timestamp for uniqueness
  this.slug = `${baseSlug}-${Date.now().toString(36)}`;
  
  next();
});

// Auto-generate SKU if not provided
productSchema.pre('save', function(next) {
  if (!this.sku) {
    const prefix = this.category?.name?.substring(0, 3).toUpperCase() || 'PRO';
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    this.sku = `${prefix}-${Date.now().toString(36)}-${random}`;
  }
  next();
});

// Update product status based on stock
productSchema.pre('save', function(next) {
  if (this.isModified('stock') || this.isModified('variations')) {
    if (this.totalStock <= 0 && this.status !== 'discontinued') {
      this.status = 'out_of_stock';
    } else if (this.totalStock > 0 && this.status === 'out_of_stock') {
      this.status = 'published';
    }
  }
  next();
});

// Methods
productSchema.methods.incrementViewCount = async function() {
  this.viewCount += 1;
  await this.save();
};

productSchema.methods.incrementPurchaseCount = async function(quantity = 1) {
  this.purchaseCount += quantity;
  this.stock = Math.max(0, this.stock - quantity);
  
  if (this.stock <= 0) {
    this.status = 'out_of_stock';
  }
  
  await this.save();
};

productSchema.methods.updateRating = async function() {
  const Review = mongoose.model('Review');
  const reviews = await Review.find({ product: this._id });
  
  if (reviews.length > 0) {
    const averageRating = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
    this.averageRating = parseFloat(averageRating.toFixed(1));
    this.reviewCount = reviews.length;
    await this.save();
  }
};

// Statics
productSchema.statics.search = async function(query, options = {}) {
  const { 
    category, 
    vendor, 
    minPrice, 
    maxPrice, 
    minRating, 
    tags, 
    status,
    sortBy = 'createdAt',
    sortOrder = 'desc',
    page = 1,
    limit = 20
  } = options;
  
  const skip = (page - 1) * limit;
  
  const filter = {
    status: 'published'
  };
  
  // Text search
  if (query) {
    filter.$text = { $search: query };
  }
  
  // Filters
  if (category) {
    filter.category = category;
  }
  
  if (vendor) {
    filter.vendor = vendor;
  }
  
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
  }
  
  if (minRating !== undefined) {
    filter.averageRating = { $gte: minRating };
  }
  
  if (tags && tags.length > 0) {
    filter.tags = { $in: tags };
  }
  
  if (status) {
    filter.status = status;
  }
  
  // Sort
  let sort = {};
  if (sortBy === 'price') {
    sort.price = sortOrder === 'asc' ? 1 : -1;
  } else if (sortBy === 'rating') {
    sort.averageRating = sortOrder === 'asc' ? 1 : -1;
  } else if (sortBy === 'popularity') {
    sort.purchaseCount = sortOrder === 'asc' ? 1 : -1;
  } else {
    sort.createdAt = sortOrder === 'asc' ? 1 : -1;
  }
  
  const [products, total] = await Promise.all([
    this.find(filter)
      .populate('category', 'name slug')
      .populate('vendor', 'name vendorProfile.storeName')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    this.countDocuments(filter)
  ]);
  
  return {
    products,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

productSchema.statics.getFeaturedProducts = async function(limit = 10) {
  return await this.find({
    status: 'published',
    featured: true
  })
  .populate('category', 'name slug')
  .populate('vendor', 'name vendorProfile.storeName')
  .sort('-createdAt')
  .limit(limit)
  .lean();
};

productSchema.statics.getTrendingProducts = async function(limit = 10) {
  return await this.find({
    status: 'published',
    trending: true
  })
  .populate('category', 'name slug')
  .populate('vendor', 'name vendorProfile.storeName')
  .sort('-purchaseCount')
  .limit(limit)
  .lean();
};

productSchema.statics.getRelatedProducts = async function(productId, limit = 5) {
  const product = await this.findById(productId);
  if (!product) return [];
  
  return await this.find({
    _id: { $ne: productId },
    category: product.category,
    status: 'published'
  })
  .populate('category', 'name slug')
  .populate('vendor', 'name vendorProfile.storeName')
  .sort('-averageRating')
  .limit(limit)
  .lean();
};

const Product = mongoose.model('Product', productSchema);

module.exports = Product;