const axios = require("axios");

const MPESA_ENV = process.env.MPESA_ENV || "sandbox"; // "sandbox" | "production"
const BASE_URL =
  MPESA_ENV === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";

let cachedToken = null;
let tokenExpiresAt = 0;

function formatPhoneNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("254") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `254${digits.slice(1)}`;
  if (digits.length === 9 && (digits.startsWith("7") || digits.startsWith("1"))) {
    return `254${digits}`;
  }
  throw new Error(`Invalid M-Pesa phone number: ${phone}`);
}

// East Africa Time (UTC+3) formatted as YYYYMMDDHHmmss
function getEatTimestamp(date = new Date()) {
  const eat = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    eat.getUTCFullYear().toString() +
    pad(eat.getUTCMonth() + 1) +
    pad(eat.getUTCDate()) +
    pad(eat.getUTCHours()) +
    pad(eat.getUTCMinutes()) +
    pad(eat.getUTCSeconds())
  );
}

function buildPassword(shortCode, passKey, timestamp) {
  return Buffer.from(`${shortCode}${passKey}${timestamp}`).toString("base64");
}

async function getAccessToken() {
  const now = Date.now();
  if (cachedToken && now < tokenExpiresAt - 15000) {
    return cachedToken;
  }

  const key = process.env.MPESA_CONSUMER_KEY;
  const secret = process.env.MPESA_CONSUMER_SECRET;
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");

  const { data } = await axios.get(
    `${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${auth}` },
    }
  );

  cachedToken = data.access_token;
  const expiresInSec = Number(data.expires_in) || 3599;
  tokenExpiresAt = now + expiresInSec * 1000;
  return cachedToken;
}

async function initiateStkPush({ phoneNumber, amount, accountReference, transactionDesc, callbackUrl }) {
  const token = await getAccessToken();
  const shortCode = process.env.MPESA_SHORT_CODE;
  const passKey = process.env.MPESA_PASSKEY;
  const timestamp = getEatTimestamp();
  const password = buildPassword(shortCode, passKey, timestamp);
  const partyA = formatPhoneNumber(phoneNumber);

  const payload = {
    BusinessShortCode: shortCode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: process.env.MPESA_TRANSACTION_TYPE || "CustomerPayBillOnline",
    Amount: Math.round(Number(amount)),
    PartyA: partyA,
    PartyB: shortCode,
    PhoneNumber: partyA,
    CallBackURL: callbackUrl || process.env.MPESA_CALLBACK_URL,
    AccountReference: String(accountReference).slice(0, 12),
    TransactionDesc: String(transactionDesc || "Inventory Payment").slice(0, 13),
  };

  console.log("stkpush", payload)

  const { data } = await axios.post(
    `${BASE_URL}/mpesa/stkpush/v1/processrequest`,
    payload,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );

  if (data.ResponseCode !== "0") {
    const error = new Error(`STK Push failed: ${data.ResponseDescription || data.errorMessage || "Unknown error"}`);
    throw error;
  }
  console.log("data", data)

  return data;
}

async function queryStkPushStatus(checkoutRequestId) {
  const token = await getAccessToken();
  const shortCode = process.env.MPESA_SHORT_CODE;
  const passKey = process.env.MPESA_PASSKEY;
  const timestamp = getEatTimestamp();
  const password = buildPassword(shortCode, passKey, timestamp);

  console.log("token", token, "shortCode", shortCode, "passKey", passKey, "timestamp", timestamp, "password", password, "checkoutRequestId", checkoutRequestId)
  const { data } = await axios.post(
    `${BASE_URL}/mpesa/stkpushquery/v1/query`,
    {
      BusinessShortCode: shortCode,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );

  return data;
}

module.exports = {
  formatPhoneNumber,
  getEatTimestamp,
  getAccessToken,
  initiateStkPush,
  queryStkPushStatus,
};