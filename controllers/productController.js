const Product = require('../models/Product');
const Category = require('../models/Category');
const Review = require('../models/Review');
const User = require('../models/User');
const { AppError, catchAsync } = require('../middleware/errorMiddleware');
const { uploadSingle, uploadMultiple, deleteImage } = require('../config/cloudinary');

// @desc    Get all products
// @route   GET /api/v1/products
// @access  Public
exports.getAllProducts = catchAsync(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    category,
    vendor,
    minPrice,
    maxPrice,
    minRating,
    tags,
    status,
    featured,
    trending,
    bestSeller,
    newArrival,
    search,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = req.query;

  const options = {
    page: parseInt(page),
    limit: parseInt(limit),
    category,
    vendor,
    minPrice: minPrice ? parseFloat(minPrice) : undefined,
    maxPrice: maxPrice ? parseFloat(maxPrice) : undefined,
    minRating: minRating ? parseFloat(minRating) : undefined,
    tags: tags ? tags.split(',') : undefined,
    status,
    sortBy,
    sortOrder
  };

  const result = await Product.search(search, options);

  res.status(200).json({
    success: true,
    ...result
  });
});

// @desc    Get single product
// @route   GET /api/v1/products/:id
// @access  Public
exports.getProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id)
    .populate('category', 'name slug')
    .populate('subcategory', 'name slug')
    .populate('vendor', 'name email vendorProfile.storeName vendorProfile.rating vendorProfile.storeLogo')
    .populate('relatedProducts', 'name slug images price')
    .populate('upsellProducts', 'name slug images price')
    .populate('crossSellProducts', 'name slug images price');

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Increment view count
  await product.incrementViewCount();

  res.status(200).json({
    success: true,
    data: product
  });
});

// @desc    Get product by slug
// @route   GET /api/v1/products/slug/:slug
// @access  Public
exports.getProductBySlug = catchAsync(async (req, res, next) => {
  const product = await Product.findOne({ slug: req.params.slug })
    .populate('category', 'name slug')
    .populate('subcategory', 'name slug')
    .populate('vendor', 'name email vendorProfile.storeName vendorProfile.rating vendorProfile.storeLogo')
    .populate('relatedProducts', 'name slug images price')
    .populate('upsellProducts', 'name slug images price')
    .populate('crossSellProducts', 'name slug images price');

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Increment view count
  await product.incrementViewCount();

  res.status(200).json({
    success: true,
    data: product
  });
});

// @desc    Create product
// @route   POST /api/v1/products
// @access  Private (Vendor)
exports.createProduct = catchAsync(async (req, res, next) => {
  // Check if user is vendor
  if (req.user.role !== 'vendor') {
    return next(new AppError('Only vendors can create products', 403));
  }

  // Check if vendor is approved
  if (req.user.vendorProfile?.storeStatus !== 'approved') {
    return next(new AppError('Your vendor account needs to be approved first', 403));
  }

  const productData = {
    ...req.body,
    vendor: req.user._id,
    createdBy: req.user._id
  };

  // Handle file uploads if present
  if (req.files) {
    if (req.files.images) {
      productData.images = req.files.images.map((file, index) => ({
        url: file.path,
        publicId: file.filename,
        isPrimary: index === 0,
        order: index
      }));
    }
    
    if (req.files.mainImage) {
      productData.images = [{
        url: req.files.mainImage[0].path,
        publicId: req.files.mainImage[0].filename,
        isPrimary: true,
        order: 0
      }];
    }
  }

  // Validate category
  const category = await Category.findById(productData.category);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  const product = await Product.create(productData);

  // Update category product count
  await Category.updateProductCount(productData.category);

  res.status(201).json({
    success: true,
    message: 'Product created successfully',
    data: product
  });
});

// @desc    Update product
// @route   PUT /api/v1/products/:id
// @access  Private (Vendor/Owner or Admin)
exports.updateProduct = catchAsync(async (req, res, next) => {
  let product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to update this product', 403));
  }

  // Check if vendor is approved (if updating as vendor)
  if (req.user.role === 'vendor' && req.user.vendorProfile?.storeStatus !== 'approved') {
    return next(new AppError('Your vendor account needs to be approved first', 403));
  }

  const updateData = { ...req.body, updatedBy: req.user._id };

  // Handle file uploads
  if (req.files) {
    if (req.files.images) {
      const newImages = req.files.images.map((file, index) => ({
        url: file.path,
        publicId: file.filename,
        isPrimary: index === 0,
        order: product.images.length + index
      }));
      
      updateData.images = [...product.images, ...newImages];
    }
    
    if (req.files.mainImage) {
      const mainImage = {
        url: req.files.mainImage[0].path,
        publicId: req.files.mainImage[0].filename,
        isPrimary: true,
        order: 0
      };
      
      // Set all existing images as not primary
      const updatedImages = product.images.map(img => ({
        ...img.toObject(),
        isPrimary: false
      }));
      
      updateData.images = [mainImage, ...updatedImages];
    }
  }

  // If category is being updated
  if (updateData.category && updateData.category !== product.category.toString()) {
    const category = await Category.findById(updateData.category);
    if (!category) {
      return next(new AppError('Category not found', 404));
    }
    
    // Update old and new category product counts
    await Promise.all([
      Category.updateProductCount(product.category),
      Category.updateProductCount(updateData.category)
    ]);
  }

  product = await Product.findByIdAndUpdate(
    req.params.id,
    updateData,
    {
      new: true,
      runValidators: true
    }
  );

  res.status(200).json({
    success: true,
    message: 'Product updated successfully',
    data: product
  });
});

// @desc    Delete product
// @route   DELETE /api/v1/products/:id
// @access  Private (Vendor/Owner or Admin)
exports.deleteProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to delete this product', 403));
  }

  // Delete images from Cloudinary
  if (product.images && product.images.length > 0) {
    for (const image of product.images) {
      if (image.publicId) {
        try {
          await deleteImage(image.publicId);
        } catch (error) {
          console.error(`Error deleting image ${image.publicId}:`, error.message);
        }
      }
    }
  }

  // Delete product
  await product.deleteOne();

  // Update category product count
  await Category.updateProductCount(product.category);

  res.status(200).json({
    success: true,
    message: 'Product deleted successfully'
  });
});

// @desc    Update product images
// @route   PUT /api/v1/products/:id/images
// @access  Private (Vendor/Owner or Admin)
exports.updateProductImages = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to update this product', 403));
  }

  if (!req.files || !req.files.images) {
    return next(new AppError('Please upload images', 400));
  }

  const images = req.files.images.map((file, index) => ({
    url: file.path,
    publicId: file.filename,
    isPrimary: index === 0,
    order: index
  }));

  // Delete old images from Cloudinary
  if (product.images && product.images.length > 0) {
    for (const image of product.images) {
      if (image.publicId) {
        try {
          await deleteImage(image.publicId);
        } catch (error) {
          console.error(`Error deleting image ${image.publicId}:`, error.message);
        }
      }
    }
  }

  product.images = images;
  product.updatedBy = req.user._id;
  await product.save();

  res.status(200).json({
    success: true,
    message: 'Product images updated successfully',
    data: product.images
  });
});

// @desc    Delete product image
// @route   DELETE /api/v1/products/:id/images/:imageId
// @access  Private (Vendor/Owner or Admin)
exports.deleteProductImage = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to update this product', 403));
  }

  const imageIndex = product.images.findIndex(
    img => img._id.toString() === req.params.imageId
  );

  if (imageIndex === -1) {
    return next(new AppError('Image not found', 404));
  }

  const image = product.images[imageIndex];

  // Delete from Cloudinary
  if (image.publicId) {
    try {
      await deleteImage(image.publicId);
    } catch (error) {
      console.error(`Error deleting image ${image.publicId}:`, error.message);
    }
  }

  // Remove from array
  product.images.splice(imageIndex, 1);
  
  // If we deleted the primary image, set first image as primary
  if (image.isPrimary && product.images.length > 0) {
    product.images[0].isPrimary = true;
  }

  product.updatedBy = req.user._id;
  await product.save();

  res.status(200).json({
    success: true,
    message: 'Image deleted successfully',
    data: product.images
  });
});

// @desc    Set primary image
// @route   PUT /api/v1/products/:id/images/:imageId/primary
// @access  Private (Vendor/Owner or Admin)
exports.setPrimaryImage = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to update this product', 403));
  }

  // Reset all images to not primary
  product.images.forEach(img => {
    img.isPrimary = false;
  });

  // Set the specified image as primary
  const image = product.images.find(
    img => img._id.toString() === req.params.imageId
  );

  if (!image) {
    return next(new AppError('Image not found', 404));
  }

  image.isPrimary = true;
  product.updatedBy = req.user._id;
  await product.save();

  res.status(200).json({
    success: true,
    message: 'Primary image updated successfully',
    data: product.images
  });
});

// @desc    Update product stock
// @route   PUT /api/v1/products/:id/stock
// @access  Private (Vendor/Owner or Admin)
exports.updateStock = catchAsync(async (req, res, next) => {
  const { stock, action = 'set' } = req.body;

  if (!stock && stock !== 0) {
    return next(new AppError('Stock value is required', 400));
  }

  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to update this product', 403));
  }

  let newStock;
  if (action === 'increment') {
    newStock = product.stock + parseInt(stock);
  } else if (action === 'decrement') {
    newStock = product.stock - parseInt(stock);
    if (newStock < 0) newStock = 0;
  } else {
    newStock = parseInt(stock);
  }

  product.stock = newStock;
  product.updatedBy = req.user._id;
  await product.save();

  res.status(200).json({
    success: true,
    message: 'Stock updated successfully',
    data: {
      stock: product.stock,
      isInStock: product.isInStock,
      isLowStock: product.isLowStock
    }
  });
});

// @desc    Update product status
// @route   PUT /api/v1/products/:id/status
// @access  Private (Vendor/Owner or Admin)
exports.updateStatus = catchAsync(async (req, res, next) => {
  const { status } = req.body;

  if (!status) {
    return next(new AppError('Status is required', 400));
  }

  const validStatuses = ['draft', 'published', 'out_of_stock', 'discontinued'];
  if (!validStatuses.includes(status)) {
    return next(new AppError('Invalid status', 400));
  }

  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  // Check permissions
  const isOwner = product.vendor.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'admin';
  
  if (!isOwner && !isAdmin) {
    return next(new AppError('Not authorized to update this product', 403));
  }

  product.status = status;
  product.updatedBy = req.user._id;
  await product.save();

  res.status(200).json({
    success: true,
    message: 'Status updated successfully',
    data: { status: product.status }
  });
});

// @desc    Get vendor products
// @route   GET /api/v1/products/vendor/:vendorId
// @access  Public
exports.getVendorProducts = catchAsync(async (req, res, next) => {
  const vendor = await User.findById(req.params.vendorId);
  
  if (!vendor || vendor.role !== 'vendor') {
    return next(new AppError('Vendor not found', 404));
  }

  const { page = 1, limit = 20, status } = req.query;

  const filter = { vendor: vendor._id };
  if (status) filter.status = status;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate('category', 'name slug')
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    Product.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    data: products,
    total,
    pages: Math.ceil(total / limit),
    page: parseInt(page),
    limit: parseInt(limit),
    vendor: {
      _id: vendor._id,
      name: vendor.name,
      storeName: vendor.vendorProfile?.storeName,
      storeLogo: vendor.vendorProfile?.storeLogo,
      rating: vendor.vendorProfile?.rating
    }
  });
});

// @desc    Get featured products
// @route   GET /api/v1/products/featured
// @access  Public
exports.getFeaturedProducts = catchAsync(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 10;
  
  const products = await Product.getFeaturedProducts(limit);

  res.status(200).json({
    success: true,
    data: products
  });
});

// @desc    Get trending products
// @route   GET /api/v1/products/trending
// @access  Public
exports.getTrendingProducts = catchAsync(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 10;
  
  const products = await Product.getTrendingProducts(limit);

  res.status(200).json({
    success: true,
    data: products
  });
});

// @desc    Get related products
// @route   GET /api/v1/products/:id/related
// @access  Public
exports.getRelatedProducts = catchAsync(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 5;
  
  const products = await Product.getRelatedProducts(req.params.id, limit);

  res.status(200).json({
    success: true,
    data: products
  });
});

// @desc    Search products
// @route   GET /api/v1/products/search
// @access  Public
exports.searchProducts = catchAsync(async (req, res, next) => {
  const { q, page = 1, limit = 20 } = req.query;

  if (!q) {
    return next(new AppError('Search query is required', 400));
  }

  const result = await Product.search(q, {
    page: parseInt(page),
    limit: parseInt(limit)
  });

  res.status(200).json({
    success: true,
    ...result
  });
});

// @desc    Get product reviews
// @route   GET /api/v1/products/:id/reviews
// @access  Public
exports.getProductReviews = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);
  
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  const { page = 1, limit = 10, rating, sortBy } = req.query;

  const reviews = await Review.getProductReviews(product._id, {
    page: parseInt(page),
    limit: parseInt(limit),
    rating: rating ? parseInt(rating) : undefined,
    sortBy
  });

  res.status(200).json({
    success: true,
    ...reviews
  });
});