const StockTransaction = require('../models/StockTranscationmodel');
const { logActivity } = require('../libs/logger.js');

module.exports.createStockTransaction = async (req, res) => {
  try {
    const { product, type, quantity, supplier } = req.body;
    const userId = req.user?._id;
    const ipAddress = req.ip;
    const role = req.user?.role;

    // 1. Role Authorization Check
    if (role !== "admin" && role !== "manager") {
      return res.status(403).json({ 
        success: false, 
        message: "Only admins and managers can create stock transactions." 
      });
    }

    // 2. Validation
    if (!product || !type || !quantity) {
      return res.status(400).json({ 
        success: false, 
        message: "Product, type, and quantity are required." 
      });
    }

    // 3. Prevent Mongoose ObjectId Casting Errors on empty string supplier
    const cleanSupplier = supplier && supplier.trim() !== "" ? supplier : null;

    // 4. Create & Save Document
    const newTransaction = new StockTransaction({
      product,
      type,
      quantity: Number(quantity),
      supplier: cleanSupplier,
    });

    await newTransaction.save();

    // 5. Populate References for immediate frontend UI updates
    const populatedTransaction = await StockTransaction.findById(newTransaction._id)
      .populate("product", "name")
      .populate("supplier", "name");

    // 6. Log Activity (Non-blocking catch safeguard)
    try {
      await logActivity({
        action: "Create Stock Transaction",
        description: `Stock transaction created for product ${newTransaction.product}`,
        entity: "stocktransaction",
        entityId: newTransaction._id,
        userId,
        ipAddress,
      });
    } catch (logErr) {
      console.error("Activity logging failed:", logErr);
    }

    // 7. Success Response
    res.status(201).json({ 
      success: true, 
      message: "Stock transaction created successfully", 
      transaction: populatedTransaction 
    });

  } catch (error) {
    console.error("Error creating stock transaction:", error);
    res.status(500).json({ 
      success: false, 
      message: error.message || "Error creating stock transaction", 
      error 
    });
  }
};

module.exports.getAllStockTransactions = async (req, res) => {
  try {
    const transactions = await StockTransaction.find()
    .sort({ transactionDate: -1 });

    console.log("Fetched stock transactions:", transactions);
    res.status(200).json({message: "Stock transaction created successfully",transactions});
  } catch (error) {
    res.status(500).json({ success: false, message: "Error fetching stock transactions", error });
  }
};


module.exports.getStockTransactionsByProduct = async (req, res) => {
  try {
    const { productId } = req.params;

    const transactions = await StockTransaction.find({ product: productId }).populate('Supplier').sort({ transactionDate: -1 });

    if (!transactions || transactions.length === 0) {
      return res.status(404).json({ success: false, message: "No transactions found for this product." });
    }

    res.status(200).json({ success: true, transactions });
  } catch (error) {
    res.status(500).json({ success: false, message: "Error fetching transactions by product", error });
  }
};


module.exports.getStockTransactionsBySupplier = async (req, res) => {
  try {
    const { supplierId } = req.params;

    const transactions = await StockTransaction.find({ supplier: supplierId }).populate('product').sort({ transactionDate: -1 });

    if (!transactions || transactions.length === 0) {
      return res.status(404).json({ success: false, message: "No transactions found for this supplier." });
    }

    res.status(200).json({ success: true, transactions });
  } catch (error) {
    res.status(500).json({ success: false, message: "Error fetching transactions by supplier", error });
  }
};


module.exports.searchStocks = async (req, res) => {
  try {
    const { query } = req.query;
    if (!query) {
      return res.status(400).json({ message: "Query parameter is required" });
    }

    const stocks = await StockTransaction.find({})
      .populate('product') 
      .then((transactions) => {
        return transactions.filter((transaction) => 
          transaction.type.toLowerCase().includes(query.toLowerCase()) ||
          (transaction.product && transaction.product.name.toLowerCase().includes(query.toLowerCase()))
        );
      });

    res.json(stocks);
  } catch (error) {
    res.status(500).json({ message: "Error finding product", error: error.message });
  }
};