const Payment = require("../models/Payment");
const Sale = require("../models/Salesmodel");
const Order = require("../models/Ordermodel");
const { initiateStkPush } = require("../utils/mpesa");
const { settleStkPayment } = require("../utils/paymentSettlement");

// POST /api/mpesa/stkpush
exports.stkPushController = async (req, res) => {
  try {
    const { phoneNumber, amount, saleId, orderId, accountReference, transactionDesc } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ message: "phoneNumber is required" });
    }
    if (!saleId && !orderId) {
      return res.status(400).json({ message: "Either saleId or orderId is required" });
    }

    let resolvedAmount = Number(amount);
    if (saleId) {
      const sale = await Sale.findById(saleId);
      if (!sale) return res.status(404).json({ message: "Sale not found" });
      if (!resolvedAmount) resolvedAmount = Number(sale.totalAmount);
    } else if (orderId) {
      const order = await Order.findById(orderId);
      if (!order) return res.status(404).json({ message: "Order not found" });
      if (!resolvedAmount) resolvedAmount = Number(order.totalAmount);
    }

    if (!resolvedAmount || resolvedAmount <= 0) {
      return res.status(400).json({ message: "Valid payment amount is required" });
    }

    const darajaRes = await initiateStkPush({
      phoneNumber,
      amount: resolvedAmount,
      accountReference: accountReference || (saleId ? `SALE-${String(saleId).slice(-6)}` : `ORD-${String(orderId).slice(-6)}`),
      transactionDesc: transactionDesc || "Inventory Payment",
    });

    const payment = await Payment.create({
      sale: saleId || undefined,
      order: orderId || undefined,
      recordedBy: req.user?._id || req.user?.id,
      amount: resolvedAmount,
      currency: "KES",
      paymentMethod: "mpesa",
      status: "pending",
      phoneNumber: String(phoneNumber),
      merchantRequestId: darajaRes.MerchantRequestID,
      checkoutRequestId: darajaRes.CheckoutRequestID,
    });

    return res.status(200).json({
      message: "STK Push sent. Prompt customer to enter M-Pesa PIN.",
      paymentId: payment._id,
      checkoutRequestId: darajaRes.CheckoutRequestID,
      merchantRequestId: darajaRes.MerchantRequestID,
    });
  } catch (error) {
    console.error("STK Push error:", error?.response?.data || error.message);
    return res.status(500).json({
      message: "Failed to initiate STK Push",
      error: error?.response?.data || error.message,
    });
  }
};

// POST /api/mpesa/callback
exports.callbackController = async (req, res) => {
  // Acknowledge Safaricom quickly
  res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });

  try {
    const stkCallback = req.body?.Body?.stkCallback;
    if (!stkCallback) {
      console.warn("Received M-Pesa callback without stkCallback body");
      return;
    }

    const {
      CheckoutRequestID: checkoutRequestId,
      ResultCode: resultCode,
      ResultDesc: resultDesc,
      CallbackMetadata,
    } = stkCallback;

    if (!checkoutRequestId) return;

    await settleStkPayment({
      checkoutRequestId,
      resultCode,
      resultDesc,
      callbackMetadataItems: CallbackMetadata?.Item || [],
    });
  } catch (error) {
    console.error("M-Pesa callback processing error:", error);
  }
};

exports.checkStkStatusController = async (req, res) => {
  try {
    const { checkoutRequestId, saleId, orderId } = req.body;

    if (!checkoutRequestId && !saleId && !orderId) {
      return res.status(400).json({
        message: "checkoutRequestId, saleId, or orderId is required",
      });
    }

    let payment = null;
    if (checkoutRequestId) {
      payment = await Payment.findOne({ checkoutRequestId });
    } else if (saleId) {
      payment = await Payment.findOne({ sale: saleId, paymentMethod: "mpesa" }).sort({
        createdAt: -1,
      });
    } else if (orderId) {
      payment = await Payment.findOne({ order: orderId, paymentMethod: "mpesa" }).sort({
        createdAt: -1,
      });
    }

    if (!payment) {
      return res.status(404).json({ message: "Payment not found" });
    }

    const activeCheckoutRequestId = payment.checkoutRequestId;

    // If already settled by callback or interval, return current status immediately
    if (payment.status !== "pending") {
      return res.status(200).json({
        status: payment.status,
        transactionReference: payment.transactionReference,
        payment,
      });
    }

    if (!activeCheckoutRequestId) {
      return res.status(400).json({
        message: "Pending payment does not have a checkoutRequestId yet",
      });
    }

    const queryRes = await queryStkPushStatus(activeCheckoutRequestId);
    if (
      typeof queryRes.ResultCode !== "undefined" &&
      Number(queryRes.ResultCode) !== 4999
    ) {
      await settleStkPayment({
        checkoutRequestId: activeCheckoutRequestId,
        resultCode: Number(queryRes.ResultCode),
        resultDesc: queryRes.ResultDesc,
        callbackMetadataItems: queryRes.CallbackMetadata?.Item || [],
      });
    }

    const updated = await Payment.findById(payment._id);
    return res.status(200).json({
      status: updated.status,
      transactionReference: updated.transactionReference,
      payment: updated,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to check STK status",
      error: error?.response?.data || error.message,
    });
  }
};