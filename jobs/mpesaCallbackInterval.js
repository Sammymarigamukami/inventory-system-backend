const Payment = require("../models/Payment");
const { queryStkPushStatus } = require("../utils/mpesa");
const { settleStkPayment } = require("../utils/paymentSettlement");

function startMpesaCallbackInterval({ intervalMs = 20000 } = {}) {
  let isRunning = false;

  const timer = setInterval(async () => {
    if (isRunning) return;
    isRunning = true;

    try {
      const now = Date.now();
      const minAgeMs = 25 * 1000;       // wait at least 25s for PIN entry
      const maxAgeMs = 10 * 60 * 1000;  // stop querying after 10 mins

      const pendingPayments = await Payment.find({
        paymentMethod: "mpesa",
        status: "pending",
        checkoutRequestId: { $exists: true, $ne: null },
        createdAt: {
          $lte: new Date(now - minAgeMs),
          $gte: new Date(now - maxAgeMs),
        },
      }).limit(25);

      for (const payment of pendingPayments) {
        try {
          const queryRes = await queryStkPushStatus(payment.checkoutRequestId);

          // Daraja returns ResultCode "0" when completed; other codes when cancelled/failed.
          // If the transaction is still being processed, ResultCode may be omitted or non-final.
          if (typeof queryRes.ResultCode !== "undefined") {
            const code = Number(queryRes.ResultCode);
            // Some Daraja query responses return 4999 ("transaction is being processed")
            if (code !== 4999) {
              await settleStkPayment({
                checkoutRequestId: payment.checkoutRequestId,
                resultCode: code,
                resultDesc: queryRes.ResultDesc,
              });
            }
          }
        } catch (err) {
          // Transient query errors (e.g. still queued) are normal while waiting for PIN
          console.debug(
            `STK query check for ${payment.checkoutRequestId}:`,
            err?.response?.data?.errorMessage || err.message
          );
        }
      }

      // Mark payments older than 10 minutes that never settled as failed
      const stalePayments = await Payment.find({
        paymentMethod: "mpesa",
        status: "pending",
        createdAt: { $lt: new Date(now - maxAgeMs) },
      }).limit(25);

      for (const stale of stalePayments) {
        await settleStkPayment({
          checkoutRequestId: stale.checkoutRequestId,
          resultCode: 1,
          resultDesc: "STK push timed out without callback confirmation",
        });
      }
    } catch (error) {
      console.error("M-Pesa callback interval error:", error);
    } finally {
      isRunning = false;
    }
  }, intervalMs);

  return () => clearInterval(timer);
}

module.exports = { startMpesaCallbackInterval };