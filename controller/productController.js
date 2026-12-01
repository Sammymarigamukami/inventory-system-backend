const Product = require("../models/Productmodel");
const logActivity = require("../libs/logger");
const cloudinary = require("../libs/Cloundinary"); 

//  ADD PRODUCT WITH CLOUDINARY UPLOAD
module.exports.Addproduct = async (req, res) => {
  const userId = req.user?._id;
  const ipAddress = req.ip;

  try {
    console.log("Request body:", req.body); // Debugging line to check the request body
    const { name, Description, description, Category, Price, quantity, image, supplier } = req.body;
    
    // Support both 'Description' and 'description' keys from frontend
    const productDescription = Description || description;

    // Basic validation
    if (!name || !Category || !productDescription || Price === undefined || quantity === undefined) {
      return res.status(400).json({ error: "Please provide all required product details." });
    }

    let imageUrl = "";

    // If image is provided (Base64 string or image URL), upload to Cloudinary
    if (image) {
      // If it's already a Cloudinary URL, keep it; otherwise upload it
      if (typeof image === "string" && image.includes("res.cloudinary.com")) {
        imageUrl = image;
      } else {
        const uploadResponse = await cloudinary.uploader.upload(image, {
          folder: "products", // Optional: organize uploads into a 'products' folder in Cloudinary
        });
        imageUrl = uploadResponse.secure_url;
      }
    }

    const createdProduct = new Product({
      name,
      description: productDescription,
      Category,
      Price,
      quantity,
      image: imageUrl,
      supplier,
    });

    await createdProduct.save();

    await logActivity({
      action: "Add Product",
      description: `Product ${name} was added`,
      entity: "product",
      entityId: createdProduct._id,
      userId,
      ipAddress,
    });

    return res.status(201).json({ message: "Product created successfully", product: createdProduct });
  } catch (error) {
    console.error("Cloudinary / Add Product Error:", error);
    return res.status(500).json({ message: "Error in creating product", error: error.message });
  }
};
// 2. GET ALL PRODUCTS
module.exports.getProduct = async (req, res) => {
  try {
    const Products = await Product.find({})
      .populate("Category")
      .populate("supplier"); // Populating supplier as well

    const totalProduct = await Product.countDocuments({});

    return res.status(200).json({ Products, totalProduct });
  } catch (error) {
    return res.status(500).json({ message: "Error getting products", error: error.message });
  }
};

// 3. REMOVE PRODUCT
module.exports.RemoveProduct = async (req, res) => {
  try {
    const { productId } = req.params;
    const userId = req.user?._id;
    const ipAddress = req.ip;

    const deletedProduct = await Product.findByIdAndDelete(productId);

    if (!deletedProduct) {
      return res.status(404).json({ message: "Product not found!" });
    }

    await logActivity({
      action: "Delete Product",
      description: `Product "${deletedProduct.name}" was deleted.`,
      entity: "product",
      entityId: deletedProduct._id,
      userId,
      ipAddress,
    });

    return res.status(200).json({ message: "Product deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: "Error deleting product", error: error.message });
  }
};

// 4. EDIT PRODUCT
module.exports.EditProduct = async (req, res) => {
  try {
    const { productId, updatedData } = req.body;
    const userId = req.user?._id;
    const role = req.user?.role;
    const ipAddress = req.ip;

    if (role !== "admin" && role !== "manager") {
      return res.status(403).json({ message: "Only admins and managers can edit products." });
    }

    if (!updatedData || typeof updatedData !== "object") {
      return res.status(400).json({ message: "Invalid update data provided." });
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      productId,
      { ...updatedData },
      { new: true, runValidators: true }
    );

    if (!updatedProduct) {
      return res.status(404).json({ message: "Product not found." });
    }

    await logActivity({
      action: "Update Product",
      description: `Product "${updatedProduct.name}" was updated.`,
      entity: "product",
      entityId: updatedProduct._id,
      userId,
      ipAddress,
    });

    return res.status(200).json(updatedProduct);
  } catch (error) {
    return res.status(500).json({ message: "Error updating product", error: error.message });
  }
};

// 5. SEARCH PRODUCT
module.exports.SearchProduct = async (req, res) => {
  try {
    const { query } = req.query;
    if (!query) {
      return res.status(400).json({ message: "Query parameter is required" });
    }

    const products = await Product.find({
      $or: [
        { name: { $regex: query, $options: "i" } },
        { description: { $regex: query, $options: "i" } }, // Matches schema 'description'
      ],
    })
      .populate("Category")
      .populate("supplier");

    return res.status(200).json(products);
  } catch (error) {
    return res.status(500).json({ message: "Error finding product", error: error.message });
  }
};

// 6. GET TOP PRODUCTS BY QUANTITY
module.exports.getTopProductsByQuantity = async (req, res) => {
  try {
    const topProducts = await Product.find({})
      .sort({ quantity: -1 })
      .limit(10);

    return res.status(200).json({ success: true, topProducts });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching products for chart", error: error.message });
  }
};