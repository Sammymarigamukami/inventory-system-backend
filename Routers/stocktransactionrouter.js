const express = require('express');
const router = express.Router();
const {createStockTransaction,getAllStockTransactions,searchStocks,getStockTransactionsByProduct,getStockTransactionsBySupplier} = require('../controller/stocktransaction');
const {authmiddleware,adminmiddleware,managermiddleware}=require('../middleware/Authmiddleware')

router.post('/createStockTransaction', authmiddleware, createStockTransaction);
router.get('/getallStockTransaction', authmiddleware, getAllStockTransactions);
router.get('/product/:productId',authmiddleware,getStockTransactionsByProduct);
router.get('/supplier/:supplierId',authmiddleware,getStockTransactionsBySupplier);
router.get('/searchstocks',searchStocks);


module.exports = router;
