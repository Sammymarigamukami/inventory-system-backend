const Order = require('../models/Ordermodel');
const logActivity = require('../libs/logger');
const ProductModel = require('../models/Productmodel');

// 1. CREATE ORDER
const createOrder = async (req, res) => {
  try {
    const { user, Description, description, Product, status } = req.body;
    const userId = req.user?._id || user;
    const ipAddress = req.ip;

    const orderDescription = Description || description;

    console.log("Create Order request received with data:", { user, Description: orderDescription, Product, status });

    if (!user) return res.status(400).json({ message: "User ID is required" });
    if (!orderDescription) return res.status(400).json({ message: "Description is required" });
    if (!status) return res.status(400).json({ message: "Status is required" });
    if (!Product?.product) return res.status(400).json({ message: "Product ID is required" });
    if (Product?.price === undefined) return res.status(400).json({ message: "Price is required" });
    if (!Product?.quantity) return res.status(400).json({ message: "Quantity is required" });

    const { product, price, quantity } = Product;
    const totalOrderAmount = price * quantity;
    console.log("totalOrderAmount",totalOrderAmount);

    // Check inventory availability
    const productRecord = await ProductModel.findById(product);
    if (!productRecord) return res.status(404).json({ message: "Product not found" });

    if (productRecord.quantity < quantity) {
      return res.status(400).json({
        message: "Insufficient product quantity",
        available: productRecord.quantity,
        requested: quantity,
      });
    }

    // Deduct stock
    productRecord.quantity -= quantity;
    await productRecord.save();

    const newOrder = new Order({
      user,
      Description: orderDescription,
      Product,
      totalAmount: totalOrderAmount,
      status,
    });

    console.log("Saving new order:", newOrder);

    await newOrder.save();

    // Log Activity
    await logActivity({
      action: "Create Order",
      description: `Order created for product ${productRecord.name}`,
      entity: "order",
      entityId: newOrder._id,
      userId,
      ipAddress,
    });

    res.status(201).json({ success: true, message: "Order created successfully", order: newOrder });
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({
      success: false,
      message: "Error in creating order",
      error: error.message,
      validationErrors: error.errors,
    });
  }
};

// 2. REMOVE ORDER (Restores product quantity back to inventory)
const Removeorder = async (req, res) => {
  try {
    const { OrdertId } = req.params;
    const userId = req.user?._id;
    const ipAddress = req.ip;

    const deletedOrder = await Order.findByIdAndDelete(OrdertId);

    if (!deletedOrder) {
      return res.status(404).json({ message: "Order is not found!" });
    }

    // Restore product stock back to inventory if applicable
    if (deletedOrder.Product?.product && deletedOrder.Product?.quantity) {
      await ProductModel.findByIdAndUpdate(deletedOrder.Product.product, {
        $inc: { quantity: deletedOrder.Product.quantity },
      });
    }

    await logActivity({
      action: "Delete order",
      description: `Order was deleted and stock was restored.`,
      entity: "order",
      entityId: deletedOrder._id,
      userId: userId,
      ipAddress: ipAddress,
    });

    res.status(200).json({ message: "Order deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Error deleting Order", error: error.message });
  }
};

// 3. GET ALL ORDERS
const getOrder = async (req, res) => {
  try {
    const orders = await Order.find({})
      .populate("Product.product", "name Price image") // Fixed 'ProductModelrice' to 'Price'
      .populate("user", "name email");

    if (!orders || orders.length === 0) {
      return res.status(404).json({ message: "No orders found" });
    }

    res.status(200).json(orders);
  } catch (error) {
    res.status(500).json({ message: "Error getting orders", error: error.message });
  }
};

// 4. UPDATE ORDER STATUS / DETAILS
const updatestatusOrder = async (req, res) => {
  try {
    const { OrderId } = req.params;
    const updates = req.body;
    const userId = req.user?._id;
    const ipAddress = req.ip;

    // Recalculate total if Product list is updated
    if (updates.Product && Array.isArray(updates.Product)) {
      updates.totalAmount = updates.Product.reduce(
        (sum, item) => sum + (item.quantity || 0) * (item.price || 0), // Fixed 'ProductModelrice' to 'price'
        0
      );
    }

    const updatedOrder = await Order.findByIdAndUpdate(OrderId, updates, { new: true });

    if (!updatedOrder) {
      return res.status(404).json({ message: "Order not found" });
    }

    await logActivity({
      action: "Update Order",
      description: `Order updated successfully.`,
      entity: "order",
      entityId: updatedOrder._id,
      userId: userId,
      ipAddress: ipAddress,
    });

    res.status(200).json({ message: "Order successfully updated", order: updatedOrder });
  } catch (error) {
    res.status(500).json({ message: "Error updating order", error: error.message });
  }
};

// 5. SEARCH ORDERS
const searchOrder = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query) {
      return res.status(400).json({ message: "Query parameter is required" });
    }

    const searchdata = await Order.find({
      $or: [
        { Description: { $regex: query, $options: "i" } },
        { Desciption: { $regex: query, $options: "i" } },
        { status: { $regex: query, $options: "i" } },
      ],
    }).populate("user", "name email").populate("Product.product", "name Price");

    res.json(searchdata);
  } catch (error) {
    res.status(500).json({ message: "Error in search Orders", error: error.message });
  }
};

// 6. ORDER STATISTICS
const getOrderStatistics = async (req, res) => {
  try {
    const orderStats = await Order.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalRevenue: { $sum: "$totalAmount" },
        },
      },
    ]);

    res.status(200).json(orderStats);
  } catch (error) {
    res.status(500).json({ message: "Error getting order statistics", error: error.message });
  }
};

module.exports = {
  createOrder,
  searchOrder,
  updatestatusOrder,
  getOrder,
  Removeorder,
  getOrderStatistics,
};