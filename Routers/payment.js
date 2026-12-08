const express = require("express");
const { stkPushController, callbackController, checkStkStatusController } = require("../controller/mpesaController");
const { startMpesaCallbackInterval } = require("../jobs/mpesaCallbackInterval");

const mpesaRouter = express.Router();

mpesaRouter.post("/stkpush", stkPushController);
mpesaRouter.post("/callback", callbackController);
mpesaRouter.post("/check-status", checkStkStatusController);


// Start after mongoose.connect(...) succeeds
startMpesaCallbackInterval({ intervalMs: 20000 });

module.exports = mpesaRouter;
