const Sale = require("../models/Salesmodel");
const ProductModel = require("../models/Productmodel");
const Inventory = require("../models/Inventorymodel");
const StockTransaction = require("../models/StockTranscationmodel");
const mongoose = require("mongoose");

function resolveInitialSaleStatuses(paymentMethod, requestedPaymentStatus, requestedStatus) {
  if (requestedStatus === "cancelled") {
    return {
      paymentStatus: requestedPaymentStatus || "pending",
      status: "cancelled",
    };
  }

  if (paymentMethod === "mpesa") {
    return {
      paymentStatus: requestedPaymentStatus === "paid" ? "paid" : "pending",
      status: requestedPaymentStatus === "paid" ? "completed" : "pending",
    };
  }

  const normalizedPaymentStatus =
    requestedPaymentStatus === "pending" ? "pending" : "paid";
  const normalizedStatus =
    requestedStatus || (normalizedPaymentStatus === "paid" ? "completed" : "pending");

  return {
    paymentStatus: normalizedPaymentStatus,
    status: normalizedStatus,
  };
}

async function syncInventoryQuantity(productId, deltaToDeduct, session) {
  // deltaToDeduct > 0 reduces stock; deltaToDeduct < 0 restores stock
  if (!deltaToDeduct) return;

  const productRecord = await ProductModel.findById(productId).session(session);
  if (!productRecord) {
    throw new Error("Product not found");
  }

  if (deltaToDeduct > 0 && productRecord.quantity < deltaToDeduct) {
    const err = new Error("Insufficient product quantity");
    err.statusCode = 400;
    err.available = productRecord.quantity;
    err.requested = deltaToDeduct;
    throw err;
  }

  const nextQty = Math.max(0, Number(productRecord.quantity) - Number(deltaToDeduct));
  productRecord.quantity = nextQty;
  await productRecord.save({ session });

  const inv = await Inventory.findOne({ product: productId }).session(session);
  if (inv) {
    inv.quantity = nextQty;
    inv.lastUpdated = new Date();
    await inv.save({ session });
  }
}

module.exports.createSale = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { customerName, products, paymentMethod, paymentStatus, status } = req.body;

    if (
      !customerName ||
      !products ||
      !products.product ||
      !products.quantity ||
      !products.price ||
      !paymentMethod
    ) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        success: false,
        message: "All required fields must be provided.",
      });
    }

    const qty = Number(products.quantity);
    const unitPrice = Number(products.price);

    if (qty <= 0 || unitPrice < 0) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        success: false,
        message: "Quantity must be greater than 0 and price cannot be negative.",
      });
    }

    const totalAmount = qty * unitPrice;

    try {
      await syncInventoryQuantity(products.product, qty, session);
    } catch (stockErr) {
      await session.abortTransaction();
      session.endSession();
      if (stockErr.statusCode === 400) {
        return res.status(400).json({
          success: false,
          message: stockErr.message,
          available: stockErr.available,
          requested: stockErr.requested,
        });
      }
      return res.status(404).json({
        success: false,
        message: stockErr.message || "Product not found",
      });
    }

    const derived = resolveInitialSaleStatuses(paymentMethod, paymentStatus, status);

    const newSale = new Sale({
      customerName: String(customerName).trim(),
      products: {
        product: products.product,
        quantity: qty,
        price: unitPrice,
      },
      totalAmount,
      paymentMethod,
      paymentStatus: derived.paymentStatus,
      status: derived.status,
    });

    await newSale.save({ session });

    await StockTransaction.create(
      [
        {
          product: products.product,
          type: "Stock-out",
          quantity: qty,
          transactionDate: new Date(),
        },
      ],
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    const populatedSale = await Sale.findById(newSale._id).populate("products.product");

    return res.status(201).json({
      success: true,
      message: "Sale created successfully",
      sale: populatedSale || newSale,
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    return res.status(500).json({
      success: false,
      message: "Error creating sale",
      error: error.message,
    });
  }
};

module.exports.getAllSales = async (req, res) => {
  try {
    const sales = await Sale.find()
      .populate("products.product")
      .sort({ createdAt: -1 });
    return res.status(200).json({ success: true, sales });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error fetching sales",
      error: error.message,
    });
  }
};

module.exports.getSaleById = async (req, res) => {
  try {
    const { saleId } = req.params;
    const sale = await Sale.findById(saleId).populate("products.product");

    if (!sale) {
      return res.status(404).json({ success: false, message: "Sale not found" });
    }

    return res.status(200).json({ success: true, sale });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error fetching sale",
      error: error.message,
    });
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
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        success: false,
        message: "Product, quantity, and price are required.",
      });
    }

    const existingSale = await Sale.findById(saleId).session(session);
    if (!existingSale) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ success: false, message: "Sale not found." });
    }

    const oldProductId = existingSale.products.product.toString();
    const newProductId = updatedData.products.product.toString();
    const oldQty = Number(existingSale.products.quantity);
    const newQty = Number(updatedData.products.quantity);
    const newPrice = Number(updatedData.products.price);

    if (oldProductId === newProductId) {
      const qtyDifference = newQty - oldQty;
      if (qtyDifference !== 0) {
        try {
          await syncInventoryQuantity(newProductId, qtyDifference, session);
          await StockTransaction.create(
            [
              {
                product: newProductId,
                type: qtyDifference > 0 ? "Stock-out" : "Stock-in",
                quantity: Math.abs(qtyDifference),
                transactionDate: new Date(),
              },
            ],
            { session }
          );
        } catch (stockErr) {
          await session.abortTransaction();
          session.endSession();
          return res.status(stockErr.statusCode || 400).json({
            success: false,
            message: stockErr.message || "Insufficient stock for update.",
          });
        }
      }
    } else {
      await syncInventoryQuantity(oldProductId, -oldQty, session);
      await StockTransaction.create(
        [
          {
            product: oldProductId,
            type: "Stock-in",
            quantity: oldQty,
            transactionDate: new Date(),
          },
        ],
        { session }
      );

      try {
        await syncInventoryQuantity(newProductId, newQty, session);
        await StockTransaction.create(
          [
            {
              product: newProductId,
              type: "Stock-out",
              quantity: newQty,
              transactionDate: new Date(),
            },
          ],
          { session }
        );
      } catch (stockErr) {
        await session.abortTransaction();
        session.endSession();
        return res.status(stockErr.statusCode || 400).json({
          success: false,
          message: stockErr.message || "Insufficient stock for new product.",
        });
      }
    }

    const updatedTotalAmount = newQty * newPrice;
    const nextPaymentMethod = updatedData.paymentMethod || existingSale.paymentMethod;
    const nextPaymentStatus =
      updatedData.paymentStatus ||
      (nextPaymentMethod !== "mpesa" && existingSale.paymentStatus !== "paid"
        ? "paid"
        : existingSale.paymentStatus);
    const nextStatus =
      updatedData.status ||
      (nextPaymentStatus === "paid" && existingSale.status !== "cancelled"
        ? "completed"
        : existingSale.status);

    const sale = await Sale.findByIdAndUpdate(
      saleId,
      {
        ...updatedData,
        customerName: updatedData.customerName
          ? String(updatedData.customerName).trim()
          : existingSale.customerName,
        products: {
          product: newProductId,
          quantity: newQty,
          price: newPrice,
        },
        totalAmount: updatedTotalAmount,
        paymentMethod: nextPaymentMethod,
        paymentStatus: nextPaymentStatus,
        status: nextStatus,
      },
      { new: true, session }
    ).populate("products.product");

    await session.commitTransaction();
    session.endSession();

    return res.status(200).json({
      success: true,
      message: "Sale updated successfully",
      sale,
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    return res.status(500).json({
      success: false,
      message: "Error updating sale",
      error: error.message,
    });
  }
};

module.exports.SearchSales = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query || query.trim() === "") {
      const allSales = await Sale.find()
        .populate("products.product")
        .sort({ createdAt: -1 });
      return res.status(200).json({ success: true, sales: allSales });
    }

    const searchdata = await Sale.find({
      $or: [
        { customerName: { $regex: query, $options: "i" } },
        { paymentMethod: { $regex: query, $options: "i" } },
      ],
    })
      .populate("products.product")
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, sales: searchdata });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error in searching sales",
      error: error.message,
    });
  }
};