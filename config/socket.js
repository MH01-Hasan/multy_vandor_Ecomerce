const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const { logger } = require("../middleware/loggerMiddleware");
let io;

const setupSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL
        ? process.env.CLIENT_URL.split(",")
        : ["http://localhost:3000"],
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error("Authentication error"));
      }

      // dynamic import to avoid circular dependency
      const User = require("../models/User");

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select("-password");

      if (!user) return next(new Error("User not found"));

      socket.user = user;
      next();
    } catch (error) {
      logger.error(`Socket authentication error: ${error.message}`);
      next(new Error("Authentication error"));
    }
  });

  io.on("connection", (socket) => {
    logger.info(`User connected: ${socket.user._id} (${socket.user.name})`);
    socket.join(`user_${socket.user._id}`);

    if (socket.user.role === "vendor") socket.join(`vendor_${socket.user._id}`);
    if (socket.user.role === "admin") socket.join("admin_room");

    // Example: Order update
    socket.on("order_update", async (data) => {
      try {
        const Order = require("../models/Order");
        const order = await Order.findById(data.orderId);
        if (!order) return;

        io.to("admin_room").emit("new_order", {
          orderId: data.orderId,
          status: data.status,
          timestamp: new Date(),
        });

        io.to(`user_${order.user}`).emit("order_status_update", {
          orderId: data.orderId,
          status: data.status,
          timestamp: new Date(),
        });

        if (order.vendor) {
          io.to(`vendor_${order.vendor}`).emit("vendor_order_update", {
            orderId: data.orderId,
            status: data.status,
            timestamp: new Date(),
          });
        }
      } catch (err) {
        logger.error(`Socket order update error: ${err.message}`);
      }
    });

    // Handle disconnect
    socket.on("disconnect", () => {
      logger.info(`User disconnected: ${socket.user._id}`);
    });
  });

  return io;
};

const getSocketInstance = () => {
  if (!io) throw new Error("Socket.io not initialized");
  return io;
};

const emitToUser = (userId, event, data) => {
  if (io) io.to(`user_${userId}`).emit(event, data);
};
const emitToVendor = (vendorId, event, data) => {
  if (io) io.to(`vendor_${vendorId}`).emit(event, data);
};
const emitToAdmin = (event, data) => {
  if (io) io.to("admin_room").emit(event, data);
};
const emitToAll = (event, data) => {
  if (io) io.emit(event, data);
};

module.exports = {
  setupSocket,
  getSocketInstance,
  emitToUser,
  emitToVendor,
  emitToAdmin,
  emitToAll,
};
