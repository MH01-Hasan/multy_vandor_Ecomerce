const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { protect, restrictTo } = require('../middleware/authMiddleware');
const { orderValidationRules, validateRequest } = require('../middleware/validationMiddleware');

// All routes are protected
router.use(protect);

// User order routes
router.post('/',
  orderValidationRules.create,
  validateRequest,
  restrictTo('user'),
  orderController.createOrder
);

router.get('/user/me', 
  restrictTo('user'), 
  orderController.getMyOrders
);

// Vendor order routes
router.get('/vendor/me',
  restrictTo('vendor'),
  orderController.getVendorOrders
);

// Admin/Vendor order management
router.get('/',
  restrictTo('admin', 'vendor'),
  orderController.getAllOrders
);

router.get('/:id',
  orderController.getOrder
);

router.get('/order-id/:orderId',
  orderController.getOrderByOrderId
);

// Order status updates
router.put('/:id/status',
  restrictTo('admin', 'vendor'),
  orderValidationRules.updateStatus,
  validateRequest,
  orderController.updateOrderStatus
);

router.put('/:id/items/:itemId/status',
  restrictTo('vendor'),
  orderController.updateOrderItemStatus
);

// Shipping updates
router.put('/:id/shipping',
  restrictTo('admin', 'vendor'),
  orderController.updateShippingDetails
);

// Order actions
router.put('/:id/cancel',
  orderController.cancelOrder
);

router.post('/:id/refund',
  restrictTo('user'),
  orderController.requestRefund
);

// Invoice generation
router.post('/:id/invoice',
  orderController.createInvoice
);

// Sales reports
router.get('/sales-report',
  restrictTo('admin', 'vendor'),
  orderController.getSalesReport
);

module.exports = router;