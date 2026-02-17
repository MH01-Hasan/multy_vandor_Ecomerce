const Category = require('../models/Category');
const Product = require('../models/Product');
const { AppError, catchAsync } = require('../middleware/errorMiddleware');

// @desc    Get all categories
// @route   GET /api/v1/categories
// @access  Public
exports.getAllCategories = catchAsync(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    sort = 'order',
    order = 'asc',
    status,
    featured,
    parent
  } = req.query;

  // Build query
  const query = {};
  if (status) query.status = status;
  if (featured) query.featured = featured === 'true';
  if (parent) query.parent = parent === 'null' ? null : parent;

  // Sorting
  const sortOptions = {};
  sortOptions[sort] = order === 'desc' ? -1 : 1;

  // Pagination
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const total = await Category.countDocuments(query);

  const categories = await Category.find(query)
    .sort(sortOptions)
    .skip(skip)
    .limit(parseInt(limit))
    .populate('parent', 'name slug')
    .populate('createdBy', 'name email')
    .lean();

  res.status(200).json({
    success: true,
    count: categories.length,
    total,
    pages: Math.ceil(total / limit),
    currentPage: parseInt(page),
    data: categories
  });
});

// @desc    Get category hierarchy
// @route   GET /api/v1/categories/hierarchy
// @access  Public
exports.getCategoryHierarchy = catchAsync(async (req, res, next) => {
  const hierarchy = await Category.getHierarchy();
  
  res.status(200).json({
    success: true,
    data: hierarchy
  });
});

// @desc    Get single category
// @route   GET /api/v1/categories/:id
// @access  Public
exports.getCategory = catchAsync(async (req, res, next) => {
  const category = await Category.findById(req.params.id)
    .populate('parent', 'name slug')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  res.status(200).json({
    success: true,
    data: category
  });
});

// @desc    Get category by slug
// @route   GET /api/v1/categories/slug/:slug
// @access  Public
exports.getCategoryBySlug = catchAsync(async (req, res, next) => {
  const category = await Category.findOne({ slug: req.params.slug })
    .populate('parent', 'name slug')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  res.status(200).json({
    success: true,
    data: category
  });
});

// @desc    Get category products
// @route   GET /api/v1/categories/:id/products
// @access  Public
exports.getCategoryProducts = catchAsync(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    sort = 'createdAt',
    order = 'desc'
  } = req.query;

  const category = await Category.findById(req.params.id);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  // Get all subcategory IDs (including current category)
  const getAllSubcategoryIds = async (categoryId) => {
    const subcategories = await Category.find({ parent: categoryId }).select('_id');
    let ids = [categoryId];
    
    for (const sub of subcategories) {
      const subIds = await getAllSubcategoryIds(sub._id);
      ids = [...ids, ...subIds];
    }
    
    return ids;
  };

  const categoryIds = await getAllSubcategoryIds(req.params.id);

  // Build product query
  const productQuery = {
    category: { $in: categoryIds },
    status: 'published'
  };

  // Sorting
  const sortOptions = {};
  sortOptions[sort] = order === 'asc' ? 1 : -1;

  // Pagination
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const total = await Product.countDocuments(productQuery);

  const products = await Product.find(productQuery)
    .sort(sortOptions)
    .skip(skip)
    .limit(parseInt(limit))
    .populate('vendor', 'name slug')
    .populate('category', 'name slug')
    .lean();

  res.status(200).json({
    success: true,
    category: {
      _id: category._id,
      name: category.name,
      slug: category.slug
    },
    count: products.length,
    total,
    pages: Math.ceil(total / limit),
    currentPage: parseInt(page),
    data: products
  });
});

// @desc    Create new category
// @route   POST /api/v1/categories
// @access  Private/Admin
exports.createCategory = catchAsync(async (req, res, next) => {
  const {
    name,
    description,
    parent,
    image,
    icon,
    color,
    attributes,
    seo,
    status,
    order,
    featured,
    metadata
  } = req.body;

  // Check if category name already exists
  const existingCategory = await Category.findOne({ name });
  if (existingCategory) {
    return next(new AppError('Category with this name already exists', 400));
  }

  const categoryData = {
    name,
    description,
    parent: parent || null,
    image,
    icon: icon || 'folder',
    color: color || '#4CAF50',
    attributes: attributes || [],
    seo,
    status: status || 'active',
    order: order || 0,
    featured: featured || false,
    metadata,
    createdBy: req.user._id,
    updatedBy: req.user._id
  };

  const category = await Category.create(categoryData);

  res.status(201).json({
    success: true,
    message: 'Category created successfully',
    data: category
  });
});

// @desc    Update category
// @route   PUT /api/v1/categories/:id
// @access  Private/Admin
exports.updateCategory = catchAsync(async (req, res, next) => {
  const category = await Category.findById(req.params.id);
  
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  // Check if updating to duplicate name
  if (req.body.name && req.body.name !== category.name) {
    const existingCategory = await Category.findOne({ 
      name: req.body.name,
      _id: { $ne: req.params.id }
    });
    if (existingCategory) {
      return next(new AppError('Category with this name already exists', 400));
    }
  }

  // Prevent circular reference in parent
  if (req.body.parent) {
    if (req.body.parent === req.params.id) {
      return next(new AppError('Category cannot be its own parent', 400));
    }
    
    // Check if parent is a descendant (prevent loops)
    const isDescendant = await checkDescendant(req.body.parent, req.params.id);
    if (isDescendant) {
      return next(new AppError('Parent cannot be a descendant of this category', 400));
    }
  }

  // Update category
  Object.assign(category, req.body);
  category.updatedBy = req.user._id;
  await category.save();

  res.status(200).json({
    success: true,
    message: 'Category updated successfully',
    data: category
  });
});

// Helper function to check descendant relationship
const checkDescendant = async (parentId, childId) => {
  if (!parentId) return false;
  
  let currentParent = await Category.findById(parentId);
  while (currentParent) {
    if (currentParent.parent && currentParent.parent.toString() === childId) {
      return true;
    }
    currentParent = await Category.findById(currentParent.parent);
  }
  return false;
};

// @desc    Delete category
// @route   DELETE /api/v1/categories/:id
// @access  Private/Admin
exports.deleteCategory = catchAsync(async (req, res, next) => {
  const category = await Category.findById(req.params.id);
  
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  // Check if category has subcategories
  const subcategories = await Category.countDocuments({ parent: req.params.id });
  if (subcategories > 0) {
    return next(new AppError('Cannot delete category with subcategories. Delete subcategories first or reassign them.', 400));
  }

  // Check if category has products
  const productCount = await Product.countDocuments({ category: req.params.id });
  if (productCount > 0) {
    return next(new AppError('Cannot delete category with products. Reassign products first.', 400));
  }

  await category.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Category deleted successfully'
  });
});

// @desc    Bulk update categories
// @route   PUT /api/v1/categories/bulk/update
// @access  Private/Admin
exports.bulkUpdateCategories = catchAsync(async (req, res, next) => {
  const { categories } = req.body;

  if (!Array.isArray(categories)) {
    return next(new AppError('Categories array is required', 400));
  }

  const updatePromises = categories.map(cat => {
    if (!cat._id) return null;
    
    return Category.findByIdAndUpdate(
      cat._id,
      { 
        ...cat,
        updatedBy: req.user._id
      },
      { new: true, runValidators: true }
    );
  }).filter(Boolean);

  const updatedCategories = await Promise.all(updatePromises);

  res.status(200).json({
    success: true,
    message: 'Categories updated successfully',
    data: updatedCategories
  });
});

// @desc    Search categories
// @route   GET /api/v1/categories/search
// @access  Public
exports.searchCategories = catchAsync(async (req, res, next) => {
  const { q, page = 1, limit = 20 } = req.query;

  if (!q) {
    return next(new AppError('Search query is required', 400));
  }

  const result = await Category.search(q, { page: parseInt(page), limit: parseInt(limit) });

  res.status(200).json({
    success: true,
    query: q,
    ...result
  });
});

// @desc    Get popular categories
// @route   GET /api/v1/categories/popular
// @access  Public
exports.getPopularCategories = catchAsync(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 10;
  
  const categories = await Category.getPopularCategories(limit);

  res.status(200).json({
    success: true,
    count: categories.length,
    data: categories
  });
});

// @desc    Update category order
// @route   PUT /api/v1/categories/:id/order
// @access  Private/Admin
exports.updateCategoryOrder = catchAsync(async (req, res, next) => {
  const { order } = req.body;

  if (order === undefined || order < 0) {
    return next(new AppError('Valid order number is required', 400));
  }

  const category = await Category.findByIdAndUpdate(
    req.params.id,
    { order, updatedBy: req.user._id },
    { new: true, runValidators: true }
  );

  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Category order updated',
    data: category
  });
});

// @desc    Toggle category status
// @route   PUT /api/v1/categories/:id/toggle-status
// @access  Private/Admin
exports.toggleCategoryStatus = catchAsync(async (req, res, next) => {
  const category = await Category.findById(req.params.id);
  
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  category.status = category.status === 'active' ? 'inactive' : 'active';
  category.updatedBy = req.user._id;
  await category.save();

  res.status(200).json({
    success: true,
    message: `Category ${category.status === 'active' ? 'activated' : 'deactivated'}`,
    data: category
  });
});