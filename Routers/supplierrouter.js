const express = require("express");
const router = express.Router();
const {createSupplier,searchSupplier,editSupplier,getAllSuppliers,deleteSupplier,getSupplierById} = require("../controller/suppliercontroller");
const { adminmiddleware }=require('../middleware/Authmiddleware')

router.post("/createsupplier", adminmiddleware, createSupplier); 
router.get("/getallsupplier", getAllSuppliers); 
router.get("/:supplierId",getSupplierById); 
router.get("/searchSupplier",searchSupplier)
router.put("/updatesupplier/:supplierId", adminmiddleware, editSupplier); 
router.delete("/:supplierId", deleteSupplier); 

module.exports = router;
