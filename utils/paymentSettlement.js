const Payment = require("../models/Payment");
const Sale = require("../models/Salesmodel");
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

async function settleStkPayment({
  checkoutRequestId,
  resultCode,
  resultDesc,
  callbackMetadataItems = [],
}) {
  if (!checkoutRequestId) return null;

  const existing = await Payment.findOne({ checkoutRequestId });
  if (!existing) {
    console.warn("settleStkPayment: No payment found for", checkoutRequestId);
    return null;
  }

  // Already finalized
  if (["completed", "failed"].includes(existing.status)) {
    return existing;
  }

  const meta = extractCallbackMetadata(callbackMetadataItems);
  const isSuccess = Number(resultCode) === 0;

  console.log("settleStkPayment:", {
    checkoutRequestId,
    resultCode,
    resultDesc,
    meta,
  });

  if (!isSuccess) {
    const failedPayment = await Payment.findOneAndUpdate(
      { _id: existing._id, status: "pending" },
      {
        $set: {
          status: "failed",
          notes: resultDesc || "STK push failed or cancelled",
        },
      },
      { new: true }
    );

    if (!failedPayment) {
      return Payment.findById(existing._id);
    }

    if (failedPayment.sale) {
      const sale = await Sale.findById(failedPayment.sale);
      if (sale && sale.paymentStatus !== "paid") {
        await Sale.findByIdAndUpdate(sale._id, {
          $set: {
            paymentStatus: "pending",
            ...(sale.status === "completed" ? { status: "pending" } : {}),
          },
        });
      }
    }

    await Notification.create({
      name: `M-Pesa payment failed (${failedPayment.amount} ${failedPayment.currency}): ${resultDesc || "Cancelled"}`,
      type: "payment_failed",
    });

    return failedPayment;
  }

  const completedPayment = await Payment.findOneAndUpdate(
    { _id: existing._id, status: "pending" },
    {
      $set: {
        status: "completed",
        paidAt: new Date(),
        transactionReference:
          meta.MpesaReceiptNumber || existing.transactionReference,
        phoneNumber: meta.PhoneNumber
          ? String(meta.PhoneNumber)
          : existing.phoneNumber,
        notes: resultDesc || "Paid via M-Pesa STK Push",
      },
    },
    { new: true }
  );

  // Another concurrent call already settled this payment
  if (!completedPayment) {
    return Payment.findById(existing._id);
  }

  // Update Sale paymentStatus and status when cumulative completed payments cover totalAmount
  if (completedPayment.sale) {
    const completedPayments = await Payment.find({
      sale: completedPayment.sale,
      status: "completed",
    });
    const paidSum = completedPayments.reduce(
      (sum, p) => sum + Number(p.amount || 0),
      0
    );

    const sale = await Sale.findById(completedPayment.sale);
    if (sale && paidSum >= Number(sale.totalAmount)) {
      await Sale.findByIdAndUpdate(sale._id, {
        $set: {
          paymentStatus: "paid",
          ...(sale.status !== "cancelled" ? { status: "completed" } : {}),
        },
      });
    }
  }

  await Notification.create({
    name: `Payment received: ${completedPayment.amount} ${completedPayment.currency} (${completedPayment.transactionReference || checkoutRequestId})`,
    type: "payment_completed",
  });

  return completedPayment;
}

module.exports = { settleStkPayment };