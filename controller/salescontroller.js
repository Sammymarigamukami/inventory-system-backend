const Sale = require("../models/Salesmodel");
const ProductModel = require('../models/Productmodel');
const mongoose = require("mongoose");

module.exports.createSale = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    console.log("Request body for creating sale:", req.body); // Debugging line to check the request body
    const { customerName, products, paymentMethod, paymentStatus, status } = req.body;

    if (!customerName || !products || !products.product || !products.quantity || !products.price || !paymentMethod) {
      await session.endSession();
      return res.status(400).json({ success: false, message: "All required fields must be provided." });
    }

    const totalAmount = products.quantity * products.price;
    console.log("Calculated total amount:", totalAmount); // Debugging line to check the calculated total amount

    // Fetch product within session
    const productRecord = await ProductModel.findById(products.product).session(session);
    if (!productRecord) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    // Check stock against products.quantity
    if (productRecord.quantity < products.quantity) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ 
        success: false,
        message: "Insufficient product quantity",
        available: productRecord.quantity,
        requested: products.quantity // Fixed: was quantity
      });
    }

    // Deduct stock
    productRecord.quantity -= products.quantity;
    await productRecord.save({ session });
    console.log(`Deducted ${products.quantity} from product ${productRecord.name}. New quantity: ${productRecord.quantity}`); // Debugging line to check the new quantity

    // Save sale
    const newSale = new Sale({
      customerName,
      products,
      totalAmount,
      paymentMethod,
      paymentStatus,
      status,
    });

    await newSale.save({ session });

    // Commit changes atomically
    await session.commitTransaction();
    session.endSession();
    console.log("done adding sales")

    res.status(201).json({ success: true, message: "Sale created successfully", sale: newSale });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ success: false, message: "Error creating sale", error: error.message });
  }
};

module.exports.getAllSales = async (req, res) => {
  try {
    const sales = await Sale.find().populate("products.product").sort({ createdAt: -1 });
    console.log("Fetched sales:", sales);
    res.status(200).json({ success: true, sales });

  } catch (error) {
    res.status(500).json({ success: false, message: "Error fetching sales", error: error.message });
  }
};

module.exports.getSaleById = async (req, res) => {
  try {
    const { saleId } = req.params;
    const sale = await Sale.findById(saleId).populate("products.product");

    if (!sale) {
      return res.status(404).json({ success: false, message: "Sale not found" });
    }

    res.status(200).json({ success: true, sale });
  } catch (error) {
    res.status(500).json({ success: false, message: "Error fetching sale", error: error.message });
  }
};

module.exports.updateSale = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { saleId } = req.params;
    const updatedData = req.body;

    if (
      !updatedData ||
      !updatedData.products ||
      !updatedData.products.product ||
      !updatedData.products.quantity ||
      !updatedData.products.price
    ) {
      await session.endSession();
      return res.status(400).json({
        success: false,
        message: "Product, quantity, and price are required."
      });
    }

    const existingSale = await Sale.findById(saleId).session(session);
    if (!existingSale) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ success: false, message: "Sale not found." });
    }

    // Handle inventory recalculation on update
    const oldProductId = existingSale.products.product.toString();
    const newProductId = updatedData.products.product.toString();
    const oldQty = existingSale.products.quantity;
    const newQty = updatedData.products.quantity;

    if (oldProductId === newProductId) {
      // Adjustment difference for the same product
      const qtyDifference = newQty - oldQty;
      if (qtyDifference !== 0) {
        const productRecord = await ProductModel.findById(newProductId).session(session);
        if (!productRecord || productRecord.quantity < qtyDifference) {
          await session.abortTransaction();
          session.endSession();
          return res.status(400).json({ success: false, message: "Insufficient stock for update." });
        }
        productRecord.quantity -= qtyDifference;
        await productRecord.save({ session });
      }
    } else {
      // Revert old product stock, deduct new product stock
      await ProductModel.findByIdAndUpdate(oldProductId, { $inc: { quantity: oldQty } }, { session });
      
      const newProductRecord = await ProductModel.findById(newProductId).session(session);
      if (!newProductRecord || newProductRecord.quantity < newQty) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({ success: false, message: "Insufficient stock for new product." });
      }
      newProductRecord.quantity -= newQty;
      await newProductRecord.save({ session });
    }

    const updatedTotalAmount = updatedData.products.quantity * updatedData.products.price;

    const sale = await Sale.findByIdAndUpdate(
      saleId,
      { ...updatedData, totalAmount: updatedTotalAmount },
      { new: true, session }
    ).populate("products.product");

    await session.commitTransaction();
    session.endSession();

    res.status(200).json({
      success: true,
      message: "Sale updated successfully",
      sale
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({
      success: false,
      message: "Error updating sale",
      error: error.message
    });
  }
};

module.exports.SearchSales = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query || query.trim() === "") {
      const allSales = await Sale.find().populate("products.product").sort({ createdAt: -1 });
      return res.status(200).json({ success: true, sales: allSales });
    }

    const searchdata = await Sale.find({
      $or: [
        { customerName: { $regex: query, $options: "i" } },
        { paymentMethod: { $regex: query, $options: "i" } }
      ]
    }).populate("products.product").sort({ createdAt: -1 });

    res.status(200).json({ success: true, sales: searchdata });

  } catch (error) {
    res.status(500).json({ success: false, message: "Error in searching sales", error: error.message });
  }
};