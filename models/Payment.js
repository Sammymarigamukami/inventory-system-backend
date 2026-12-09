const mongoose = require("mongoose");

const PaymentSchema = new mongoose.Schema(
  {
    sale: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sale",
      index: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      index: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    amount: {
      type: Number,
      required: [true, "Payment amount is required"],
      min: [0.01, "Payment amount must be greater than 0"],
    },
    currency: {
      type: String,
      default: "KES",
      trim: true,
      uppercase: true,
    },
    paymentMethod: {
      type: String,
      enum: ["cash", "creditcard", "banktransfer", "mpesa"],
      required: [true, "Payment method is required"],
    },
    status: {
      type: String,
      enum: ["pending", "completed", "failed", "refunded", "partially_refunded"],
      default: "pending",
      index: true,
    },
    merchantRequestId: {
      type: String,
      trim: true,
    },
    checkoutRequestId: {
      type: String,
      trim: true,
      index: true,
    },
    transactionReference: {
      type: String,
      trim: true,
      // e.g. M-Pesa receipt code like "SH12ABC34D", bank ref, or gateway charge ID
    },
    phoneNumber: {
      type: String,
      trim: true,
      // Useful for M-Pesa / mobile money payments
    },
    paidAt: {
      type: Date,
    },
    notes: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Automatically stamp paidAt when marked completed
PaymentSchema.pre("save", function (next) {
  if (this.isModified("status") && this.status === "completed" && !this.paidAt) {
    this.paidAt = new Date();
  }
  next();
});

PaymentSchema.index({ createdAt: -1 });

const Payment = mongoose.model("Payment", PaymentSchema);

module.exports = Payment;