import { schedule } from 'node-cron';
import Cart from '../models/Cart.js';
import Review from '../models/Review.js';
import Notification from '../models/Notification.js';



import { logger } from '../middleware/loggerMiddleware.js';

const setupCronJobs = () => {
  // Clean up abandoned carts every hour
  schedule('0 * * * *', async () => {
    try {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      
      // Find carts older than 1 hour without orders
      const abandonedCarts = await Cart.find({
        updatedAt: { $lt: oneHourAgo },
        'items.0': { $exists: true }
      }).populate('user', 'email name');

      for (const cart of abandonedCarts) {
        // Send reminder email
        if (cart.user?.email) {
          await sendEmail({
            to: cart.user.email,
            subject: 'Items in Your Cart',
            template: 'cartReminder',
            context: {
              name: cart.user.name,
              cartItems: cart.items.length,
              cartUrl: `${process.env.CLIENT_URL}/cart`
            }
          });
        }

        // Remove old carts after 24 hours
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        if (cart.updatedAt < twentyFourHoursAgo) {
          await Cart.findByIdAndDelete(cart._id);
        }
      }

      logger.info(`Processed ${abandonedCarts.length} abandoned carts`);
    } catch (error) {
      logger.error(`Cron job error (abandoned carts): ${error.message}`);
    }
  });

  // Update product ratings daily at midnight
  schedule('0 0 * * *', async () => {
    try {
      const products = await _find({});
      
      for (const product of products) {
        const reviews = await Review.find({ product: product._id });
        
        if (reviews.length > 0) {
          const averageRating = reviews.reduce((acc, review) => acc + review.rating, 0) / reviews.length;
          const reviewCount = reviews.length;
          
          await findByIdAndUpdate(product._id, {
            averageRating: parseFloat(averageRating.toFixed(1)),
            reviewCount
          });
        }
      }
      
      logger.info('Updated product ratings');
    } catch (error) {
      logger.error(`Cron job error (update ratings): ${error.message}`);
    }
  });

  // Send weekly sales reports every Monday at 9 AM
  schedule('0 9 * * 1', async () => {
    try {
      const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      
      // Get vendors with orders in the last week
      const vendors = await __find({ role: 'vendor' });
      
      for (const vendor of vendors) {
        const vendorOrders = await find({
          vendor: vendor._id,
          createdAt: { $gte: oneWeekAgo },
          status: 'delivered'
        });
        
        const totalSales = vendorOrders.reduce((sum, order) => sum + order.totalAmount, 0);
        const orderCount = vendorOrders.length;
        
        // Send email report to vendor
        await sendEmail({
          to: vendor.email,
          subject: 'Weekly Sales Report',
          template: 'weeklySalesReport',
          context: {
            name: vendor.name,
            startDate: oneWeekAgo.toLocaleDateString(),
            endDate: new Date().toLocaleDateString(),
            totalSales: totalSales.toFixed(2),
            orderCount,
            averageOrderValue: orderCount > 0 ? (totalSales / orderCount).toFixed(2) : '0.00'
          }
        });
      }
      
      logger.info('Sent weekly sales reports to vendors');
    } catch (error) {
      logger.error(`Cron job error (weekly reports): ${error.message}`);
    }
  });

  // Clean up old notifications daily at 3 AM
  schedule('0 3 * * *', async () => {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      
      await Notification.deleteMany({
        createdAt: { $lt: thirtyDaysAgo },
        read: true
      });
      
      logger.info('Cleaned up old notifications');
    } catch (error) {
      logger.error(`Cron job error (clean notifications): ${error.message}`);
    }
  });

  // Check for low stock products every 6 hours
  schedule('0 */6 * * *', async () => {
    try {
      const lowStockProducts = await _find({
        stock: { $lte: 10 },
        status: 'published'
      }).populate('vendor', 'email name');
      
      for (const product of lowStockProducts) {
        if (product.vendor?.email) {
          await sendEmail({
            to: product.vendor.email,
            subject: 'Low Stock Alert',
            template: 'lowStockAlert',
            context: {
              name: product.vendor.name,
              productName: product.name,
              currentStock: product.stock,
              productUrl: `${process.env.CLIENT_URL}/product/${product._id}`
            }
          });
        }
      }
      
      logger.info(`Sent ${lowStockProducts.length} low stock alerts`);
    } catch (error) {
      logger.error(`Cron job error (low stock): ${error.message}`);
    }
  });

  // Update order statuses automatically
  schedule('*/30 * * * *', async () => {
    try {
      const processingOrders = await find({
        status: 'processing',
        createdAt: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      });
      
      for (const order of processingOrders) {
        order.status = 'shipped';
        await order.save();
        
        // Send notification to user
        await Notification.create({
          user: order.user,
          type: 'order_update',
          title: 'Order Shipped',
          message: `Your order #${order.orderId} has been shipped`,
          data: { orderId: order._id }
        });
      }
      
      logger.info(`Updated ${processingOrders.length} orders to shipped status`);
    } catch (error) {
      logger.error(`Cron job error (order status): ${error.message}`);
    }
  });

  console.log('Cron jobs scheduled successfully');
};

export default { setupCronJobs };