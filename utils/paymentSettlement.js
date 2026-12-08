const Payment = require("../models/Payment");
const Sale = require("../models/Salesmodel");
const Order = require("../models/Ordermodel");
const Inventory = require("../models/Inventorymodel");
const StockTransaction = require("../models/StockTranscationmodel");
const Notification = require("../models/Notificationmodel");

function extractCallbackMetadata(items = []) {
  const map = {};
  for (const item of items) {
    if (item && item.Name) {
      map[item.Name] = item.Value;
    }
  }
  return map;
}

async function settleStkPayment({ checkoutRequestId, resultCode, resultDesc, callbackMetadataItems = [] }) {
  const payment = await Payment.findOne({ checkoutRequestId });
  if (!payment) return null;

  // Idempotency guard: already finalized
  if (["completed", "failed"].includes(payment.status)) {
    return payment;
  }

  const meta = extractCallbackMetadata(callbackMetadataItems);
  const isSuccess = Number(resultCode) === 0;

  if (!isSuccess) {
    payment.status = "failed";
    payment.notes = resultDesc || "STK push failed or cancelled";
    await payment.save();

    if (payment.sale) {
      await Sale.findByIdAndUpdate(payment.sale, { paymentStatus: "pending" });
    }

    await Notification.create({
      name: `M-Pesa payment failed (${payment.amount} ${payment.currency}): ${resultDesc || "Cancelled"}`,
      type: "payment_failed",
    });

    return payment;
  }

  payment.status = "completed";
  payment.paidAt = new Date();
  payment.transactionReference = meta.MpesaReceiptNumber || payment.transactionReference;
  payment.phoneNumber = meta.PhoneNumber ? String(meta.PhoneNumber) : payment.phoneNumber;
  payment.notes = resultDesc || "Paid via M-Pesa STK Push";
  await payment.save();

  // 1. Update Sale payment status & fulfill stock if tied to a Sale
  if (payment.sale) {
    const completedPayments = await Payment.find({
      sale: payment.sale,
      status: "completed",
    });
    const paidSum = completedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const sale = await Sale.findById(payment.sale);
    if (sale) {
      if (paidSum >= Number(sale.totalAmount)) {
        sale.paymentStatus = "paid";
        if (sale.status === "pending") {
          sale.status = "completed";
        }
      }
      await sale.save();

      // Deduct stock if Sale has product line item(s)
      const items = Array.isArray(sale.products) ? sale.products : sale.products ? [sale.products] : [];
      for (const line of items) {
        if (!line.product || !line.quantity) continue;

        const inv = await Inventory.findOne({ product: line.product });
        if (inv) {
          inv.quantity = Math.max(0, Number(inv.quantity) - Number(line.quantity));
          inv.lastUpdated = new Date();
          await inv.save(); // triggers pre("save") low-stock / out-of-stock status
        }

        await StockTransaction.create({
          product: line.product,
          type: "Stock-out",
          quantity: Number(line.quantity),
          transactionDate: new Date(),
        });
      }
    }
  }

  // 2. Update Order status if tied to an Order
  if (payment.order) {
    const order = await Order.findById(payment.order);
    if (order && order.status === "pending") {
      order.status = "processing";
      await order.save();
    }
  }

  // 3. Log Notification
  await Notification.create({
    name: `Payment received: ${payment.amount} ${payment.currency} (${payment.transactionReference || checkoutRequestId})`,
    type: "payment_completed",
  });

  return payment;
}

module.exports = { settleStkPayment };