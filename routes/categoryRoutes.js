const express = require('express');
const router = express.Router();
const categoryController = require('../controllers/categoryController');
const { protect, restrictTo } = require('../middleware/authMiddleware');

// Public routes
router.get('/', 
  categoryController.getAllCategories
);

router.get('/hierarchy', 
  categoryController.getCategoryHierarchy
);

router.get('/search', 
  categoryController.searchCategories
);

router.get('/popular', 
  categoryController.getPopularCategories
);

router.get('/slug/:slug', 
  categoryController.getCategoryBySlug
);

router.get('/:id', 
  categoryController.getCategory
);

router.get('/:id/products', 
  categoryController.getCategoryProducts
);

// Protected routes (Admin only)
router.use(protect);
router.use(restrictTo('admin'));

router.post('/', 
  categoryController.createCategory
);

router.put('/:id', 
  categoryController.updateCategory
);

router.delete('/:id', 
  categoryController.deleteCategory
);

router.put('/:id/order', 
  categoryController.updateCategoryOrder
);

router.put('/:id/toggle-status', 
  categoryController.toggleCategoryStatus
);

router.put('/bulk/update', 
  categoryController.bulkUpdateCategories
);

module.exports = router;