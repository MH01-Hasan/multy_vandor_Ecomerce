const mongoose = require('mongoose');
const { logger } = require('../middleware/loggerMiddleware');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    });

    logger.info(`MongoDB Connected: ${conn.connection.host}`);

    // Connection events
    mongoose.connection.on('error', (err) => {
      logger.error(`MongoDB connection error: ${err}`);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected');
    });

    // Set up indexes
    await setupIndexes();

  } catch (error) {
    logger.error(`Error connecting to MongoDB: ${error.message}`);
    process.exit(1);
  }
};

const setupIndexes = async () => {
  try {
    // Create indexes for better performance
    const db = mongoose.connection.db;
    
    // User indexes
    await db.collection('users').createIndex({ email: 1 }, { unique: true });
    await db.collection('users').createIndex({ role: 1 });
    await db.collection('users').createIndex({ vendorId: 1 });
    await db.collection('users').createIndex({ createdAt: -1 });
    
    // Product indexes
    await db.collection('products').createIndex({ name: 'text', description: 'text' });
    await db.collection('products').createIndex({ category: 1 });
    await db.collection('products').createIndex({ vendor: 1 });
    await db.collection('products').createIndex({ status: 1 });
    await db.collection('products').createIndex({ price: 1 });
    await db.collection('products').createIndex({ averageRating: -1 });
    await db.collection('products').createIndex({ createdAt: -1 });
    
    // Order indexes
    await db.collection('orders').createIndex({ orderId: 1 }, { unique: true });
    await db.collection('orders').createIndex({ user: 1 });
    await db.collection('orders').createIndex({ vendor: 1 });
    await db.collection('orders').createIndex({ status: 1 });
    await db.collection('orders').createIndex({ createdAt: -1 });
    await db.collection('orders').createIndex({ totalAmount: 1 });
    
    // Payment indexes
    // await db.collection('payments').createIndex({ paymentId: 1 }, { unique: true });
    // await db.collection('payments').createIndex({ order: 1 });
    // await db.collection('payments').createIndex({ status: 1 });
    
    // Review indexes
    await db.collection('reviews').createIndex({ product: 1, user: 1 }, { unique: true });
    await db.collection('reviews').createIndex({ rating: 1 });
    
    logger.info('Database indexes created successfully');
  } catch (error) {
    logger.error(`Error creating indexes: ${error.message}`);
  }
};

module.exports = connectDB;