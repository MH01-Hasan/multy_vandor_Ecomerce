const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Category name is required'],
    trim: true,
    unique: true,
    minlength: [2, 'Category name must be at least 2 characters'],
    maxlength: [100, 'Category name cannot exceed 100 characters']
  },
  slug: {
    type: String,
    unique: true,
    lowercase: true,
    index: true
  },
  description: {
    type: String,
    trim: true,
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  parent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    default: null
  },
  image: {
    url: String,
    publicId: String,
    altText: String
  },
  

  attributes: [{
    name: String,
    values: [String],
    isRequired: {
      type: Boolean,
      default: false
    },
    isFilterable: {
      type: Boolean,
      default: true
    }
  }],
  seo: {
    title: String,
    description: String,
    keywords: [String]
  },
  status: {
    type: String,
    enum: ['active', 'inactive'],
    default: 'active'
  },
  order: {
    type: Number,
    default: 0
  },
  featured: {
    type: Boolean,
    default: false
  },
  productCount: {
    type: Number,
    default: 0
  },
  totalSales: {
    type: Number,
    default: 0
  },
  averageRating: {
    type: Number,
    min: 0,
    max: 5,
    default: 0
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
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
categorySchema.index({ slug: 1 }, { unique: true });
categorySchema.index({ parent: 1 });
categorySchema.index({ status: 1 });
categorySchema.index({ order: 1 });
categorySchema.index({ featured: 1 });
categorySchema.index({ productCount: -1 });

// Virtual for subcategories
categorySchema.virtual('subcategories', {
  ref: 'Category',
  localField: '_id',
  foreignField: 'parent',
  justOne: false
});

// Virtual for products
categorySchema.virtual('products', {
  ref: 'Product',
  localField: '_id',
  foreignField: 'category',
  justOne: false
});

// Virtual for breadcrumb
categorySchema.virtual('breadcrumb').get(function() {
  const breadcrumb = [];
  let current = this;
  
  while (current) {
    breadcrumb.unshift({
      _id: current._id,
      name: current.name,
      slug: current.slug
    });
    
    if (current.parent && typeof current.parent === 'object') {
      current = current.parent;
    } else {
      current = null;
    }
  }
  
  return breadcrumb;
});

// Auto-generate slug from name
categorySchema.pre('save', function(next) {
  if (!this.isModified('name')) return next();
  
  this.slug = this.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
    
  next();
});

// Update product count when products are added/removed
categorySchema.statics.updateProductCount = async function(categoryId) {
  const Product = mongoose.model('Product');
  const count = await Product.countDocuments({ 
    category: categoryId,
    status: 'published'
  });
  
  await this.findByIdAndUpdate(categoryId, { productCount: count });
};

// Get category hierarchy
categorySchema.statics.getHierarchy = async function() {
  const categories = await this.find({ status: 'active' })
    .sort({ order: 1, name: 1 })
    .lean();
  
  const buildTree = (parentId = null) => {
    return categories
      .filter(cat => 
        (parentId === null && !cat.parent) || 
        (cat.parent && cat.parent.toString() === parentId)
      )
      .map(cat => ({
        ...cat,
        children: buildTree(cat._id.toString())
      }));
  };
  
  return buildTree();
};

// Get popular categories
categorySchema.statics.getPopularCategories = async function(limit = 10) {
  return await this.find({ status: 'active' })
    .sort({ productCount: -1, totalSales: -1 })
    .limit(limit)
    .select('name slug image productCount totalSales');
};

// Search categories
categorySchema.statics.search = async function(query, options = {}) {
  const { limit = 20, page = 1 } = options;
  const skip = (page - 1) * limit;
  
  const searchQuery = {
    $or: [
      { name: { $regex: query, $options: 'i' } },
      { description: { $regex: query, $options: 'i' } }
    ],
    status: 'active'
  };
  
  const [categories, total] = await Promise.all([
    this.find(searchQuery)
      .skip(skip)
      .limit(limit)
      .sort({ productCount: -1, name: 1 }),
    this.countDocuments(searchQuery)
  ]);
  
  return {
    categories,
    total,
    pages: Math.ceil(total / limit),
    page,
    limit
  };
};

const Category = mongoose.model('Category', categorySchema);

module.exports = Category;