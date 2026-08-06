const Supplier = require("../models/Suppliermodel");
const logActivity = require('../libs/logger.js');

// Helper for standardized error payloads
const handleError = (res, statusCode, message, error = null) => {
  const payload = { success: false, message };
  if (error) payload.error = error.message || error;
  return res.status(statusCode).json(payload);
};

/**
 * Create a new supplier
 */
module.exports.createSupplier = async (req, res) => {
  try {
    const { name, contactInfo, productsSupplied } = req.body;
    const userId = req.user?._id;
    const ipAddress = req.ip;

    if (!name || !contactInfo || !productsSupplied) {
      return handleError(res, 400, "Name, contactInfo, and productsSupplied are required fields.");
    }

    if (!Array.isArray(productsSupplied)) {
      return handleError(res, 400, "productsSupplied must be an array of Product IDs.");
    }

    const newSupplier = new Supplier({
      name,
      contactInfo,
      productsSupplied,
    });

    await newSupplier.save();
    await newSupplier.populate("productsSupplied");

    // Non-blocking activity log
    logActivity({
      action: "Create Supplier",
      description: `Created new supplier: ${newSupplier.name}`,
      entity: "supplier",
      entityId: newSupplier._id,
      userId,
      ipAddress,
    }).catch((err) => console.error("Activity logging failed (createSupplier):", err));

    return res.status(201).json({
      success: true,
      message: "Supplier created successfully",
      supplier: newSupplier,
    });
  } catch (error) {
    return handleError(res, 500, "Error creating supplier", error);
  }
};

/**
 * Retrieve all suppliers with populated product details
 */
module.exports.getAllSuppliers = async (req, res) => {
  try {
    const suppliers = await Supplier.find()
      .populate("productsSupplied")
      .lean();

      console.log("Retrieved suppliers:", suppliers); // Debugging log

    return res.status(200).json({
      success: true,
      count: suppliers.length,
      suppliers,
    });
  } catch (error) {
    return handleError(res, 500, "Error fetching suppliers", error);
  }
};

/**
 * Retrieve a single supplier by ObjectId
 */
module.exports.getSupplierById = async (req, res) => {
  try {
    const { supplierId } = req.params;

    const supplier = await Supplier.findById(supplierId).populate("productsSupplied");

    if (!supplier) {
      return handleError(res, 404, "Supplier not found");
    }

    return res.status(200).json({ success: true, supplier });
  } catch (error) {
    return handleError(res, 500, "Error fetching supplier", error);
  }
};

/**
 * Update an existing supplier record safely
 */
module.exports.editSupplier = async (req, res) => {
  try {
    const { supplierId } = req.params;
    const { name, contactInfo, productsSupplied } = req.body;
    const userId = req.user?._id;
    const ipAddress = req.ip;

    const updateFields = {};

    if (name !== undefined) updateFields.name = name;
    if (Array.isArray(productsSupplied)) updateFields.productsSupplied = productsSupplied;

    if (contactInfo && typeof contactInfo === "object") {
      if (contactInfo.phone !== undefined) updateFields["contactInfo.phone"] = contactInfo.phone;
      if (contactInfo.email !== undefined) updateFields["contactInfo.email"] = contactInfo.email;
      if (contactInfo.address !== undefined) updateFields["contactInfo.address"] = contactInfo.address;
    }

    const updatedSupplier = await Supplier.findByIdAndUpdate(
      supplierId,
      { $set: updateFields },
      { new: true, runValidators: true }
    ).populate("productsSupplied");

    if (!updatedSupplier) {
      return handleError(res, 404, "Supplier not found");
    }

    // Non-blocking activity log
    logActivity({
      action: "Edit Supplier",
      description: `Updated supplier details for: ${updatedSupplier.name}`,
      entity: "supplier",
      entityId: updatedSupplier._id,
      userId,
      ipAddress,
    }).catch((err) => console.error("Activity logging failed (editSupplier):", err));

    return res.status(200).json({
      success: true,
      message: "Supplier updated successfully",
      supplier: updatedSupplier,
    });
  } catch (error) {
    return handleError(res, 500, "Error updating supplier", error);
  }
};

/**
 * Remove a supplier record
 */
module.exports.deleteSupplier = async (req, res) => {
  try {
    const { supplierId } = req.params;
    const userId = req.user?._id;
    const ipAddress = req.ip;

    const supplier = await Supplier.findByIdAndDelete(supplierId);

    if (!supplier) {
      return handleError(res, 404, "Supplier not found");
    }

    // Non-blocking activity log
    logActivity({
      action: "Delete Supplier",
      description: `Deleted supplier: ${supplier.name} (ID: ${supplierId})`,
      entity: "supplier",
      entityId: supplier._id,
      userId,
      ipAddress,
    }).catch((err) => console.error("Activity logging failed (deleteSupplier):", err));

    return res.status(200).json({
      success: true,
      message: "Supplier deleted successfully",
      deletedId: supplierId,
    });
  } catch (error) {
    return handleError(res, 500, "Error deleting supplier", error);
  }
};

/**
 * Case-insensitive search by supplier name (Regex injection protected)
 */
module.exports.searchSupplier = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query || !query.trim()) {
      return handleError(res, 400, "Search query parameter is required.");
    }

    const sanitizedQuery = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const suppliers = await Supplier.find({
      name: { $regex: sanitizedQuery, $options: "i" },
    }).populate("productsSupplied");

    return res.status(200).json({
      success: true,
      count: suppliers.length,
      suppliers,
    });
  } catch (error) {
    return handleError(res, 500, "Error executing supplier search", error);
  }
};