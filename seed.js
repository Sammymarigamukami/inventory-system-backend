const mongoose = require("mongoose");
const dotenv = require("dotenv");
const Product = require("./models/Productmodel.js");
const Category = require("./models/Categorymodel.js");
const Supplier = require("./models/Suppliermodel.js");
const User = require("./models/Usermodel.js");
const Inventory = require("./models/Inventorymodel.js");
const Notification = require("./models/Notificationmodel.js");
const Order = require("./models/Ordermodel.js");
const Sale = require("./models/Salesmodel.js");
const StockTransaction = require("./models/StockTranscationmodel.js");

dotenv.config();

const MONGO_URI = process.env.MONGODB_URL;

const seedDatabase = async () => {
  try {
    // 1. Connect to MongoDB
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB for seeding...");

    // 2. Fetch existing manual users
    const existingUsers = await User.find({});
    if (existingUsers.length === 0) {
      console.warn(" Warning: No existing users found in database! Make sure you've manually created at least one user first.");
    } else {
      console.log(`Found ${existingUsers.length} existing user(s) to reference in seed records.`);
    }

    // Fallback ID if no users exist in database yet
    const defaultUserId = existingUsers[0]?._id || new mongoose.Types.ObjectId();

    // 3. Clear existing non-user collections
    await Promise.all([
      Product.deleteMany({}),
      Category.deleteMany({}),
      Supplier.deleteMany({}),
      Inventory.deleteMany({}),
      Notification.deleteMany({}),
      Order.deleteMany({}),
      Sale.deleteMany({}),
      StockTranscation.deleteMany({})
    ]);
    console.log("Cleared database collections (Users were preserved).");

    // 4. Seed Categories
    const categories = await Category.insertMany([
      { name: "Electronics", description: "Gadgets, adapters, and tech accessories" },
      { name: "Office Supplies", description: "Stationery, paper, and desk equipment" },
      { name: "Peripherals", description: "Monitors, keyboards, mice, and audio equipment" },
      { name: "Networking", description: "Routers, cables, switches, and access points" },
      { name: "Furniture", description: "Ergonomic chairs, standing desks, and storage solutions" }
    ]);
    console.log(`Seeded ${categories.length} Categories.`);

    // 5. Seed Suppliers
    const suppliers = await Supplier.insertMany([
      {
        name: "TechDistro Ltd",
        contactInfo: {
          email: "contact@techdistro.com",
          phone: "+123456789",
          address: "100 Innovation Way, Tech City"
        }
      },
      {
        name: "Global Office Supplies",
        contactInfo: {
          email: "sales@globaloffice.com",
          phone: "+987654321",
          address: "45 Business Park, Commerce Center"
        }
      },
      {
        name: "Apex Network Logistics",
        contactInfo: {
          email: "support@apexnet.com",
          phone: "+1122334455",
          address: "12 Fiber Optic Blvd, Silicon Valley"
        }
      }
    ]);
    console.log(`Seeded ${suppliers.length} Suppliers.`);

    // 6. Seed Expanded Products
    const productsData = [
      {
        name: "Wireless Ergonomic Mouse",
        description: "High-precision optical wireless mouse with rechargeable battery.",
        Category: categories[2]._id,
        Price: 29.99,
        quantity: 150,
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[0]._id
      },
      {
        name: "Mechanical Gaming Keyboard",
        description: "RGB tactile mechanical switches with detachable USB-C cable.",
        Category: categories[2]._id,
        Price: 89.99,
        quantity: 5, 
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[0]._id
      },
      {
        name: "Ergonomic Desk Chair",
        description: "Breathable mesh back with adjustable lumbar support and headrest.",
        Category: categories[4]._id,
        Price: 199.99,
        quantity: 0, // Out-of-stock
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[1]._id
      },
      {
        name: "USB-C Multi-port Hub",
        description: "7-in-1 adapter featuring 4K HDMI, SD card reader, and 85W PD charging.",
        Category: categories[0]._id,
        Price: 39.99,
        quantity: 200,
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[0]._id
      },
      {
        name: '27" 4K UHD Monitor',
        description: "IPS panel with 99% sRGB color gamut and height-adjustable stand.",
        Category: categories[2]._id,
        Price: 349.50,
        quantity: 42,
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[0]._id
      },
      {
        name: "Gigabit Ethernet Router",
        description: "Dual-band Wi-Fi 6 router with 4 Gigabit LAN ports and MU-MIMO support.",
        Category: categories[3]._id,
        Price: 119.00,
        quantity: 3, // Low-stock
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[2]._id
      },
      {
        name: "Adjustable Standing Desk",
        description: "Dual-motor electric standing desk frame with memory presets.",
        Category: categories[4]._id,
        Price: 420.00,
        quantity: 18,
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[1]._id
      },
      {
        name: "Cat6 Ethernet Cable (50ft)",
        description: "Heavy-duty outdoor-rated RJ45 network patch cable.",
        Category: categories[3]._id,
        Price: 15.99,
        quantity: 300,
        image: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        supplier: suppliers[2]._id
      }
    ];

    const seededProducts = await Product.insertMany(productsData);
    console.log(`Seeded ${seededProducts.length} Products.`);

    // Update Suppliers with initial productsSupplied reference
    await Supplier.findByIdAndUpdate(suppliers[0]._id, { productsSupplied: seededProducts[0]._id });
    await Supplier.findByIdAndUpdate(suppliers[1]._id, { productsSupplied: seededProducts[2]._id });
    await Supplier.findByIdAndUpdate(suppliers[2]._id, { productsSupplied: seededProducts[5]._id });

    // 7. Seed Inventory Items
    const inventoryData = seededProducts.map(p => ({
      product: p._id,
      quantity: p.quantity
    }));

    const seededInventory = await Inventory.create(inventoryData);
    console.log(`Seeded ${seededInventory.length} Inventory records.`);

    // 8. Seed Notifications
    const notificationData = [
      { name: "Low stock alert: Mechanical Gaming Keyboard", type: "LOW_STOCK" },
      { name: "Out of stock alert: Ergonomic Desk Chair", type: "OUT_OF_STOCK" },
      { name: "Low stock alert: Gigabit Ethernet Router", type: "LOW_STOCK" },
      { name: "New supplier registered: Apex Network Logistics", type: "SUPPLIER_ADDED" },
      { name: "Bulk inventory added: Cat6 Ethernet Cable", type: "STOCK_UPDATE" }
    ];

    const seededNotifications = await Notification.insertMany(notificationData);
    console.log(`Seeded ${seededNotifications.length} Notifications.`);

    // 9. Seed Orders (uses manually created user IDs if available)
    const orderData = [
      {
        user: existingUsers[0]?._id || defaultUserId,
        Description: "Purchase order for Wireless Ergonomic Mice",
        Product: { product: seededProducts[0]._id, quantity: 5, price: seededProducts[0].Price },
        totalAmount: seededProducts[0].Price * 5,
        status: "delivered",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png"
      },
      {
        user: existingUsers[1]?._id || existingUsers[0]?._id || defaultUserId,
        Description: "Restock order for USB-C Multi-port Hubs",
        Product: { product: seededProducts[3]._id, quantity: 10, price: seededProducts[3].Price },
        totalAmount: seededProducts[3].Price * 10,
        status: "pending",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png"
      },
      {
        user: existingUsers[0]?._id || defaultUserId,
        Description: "Office upgrade: 27\" Monitors",
        Product: { product: seededProducts[4]._id, quantity: 2, price: seededProducts[4].Price },
        totalAmount: seededProducts[4].Price * 2,
        status: "shipped",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png"
      }
    ];

    const seededOrders = await Order.insertMany(orderData);
    console.log(`Seeded ${seededOrders.length} Orders.`);

    // 10. Seed Sales
    const salesData = [
      {
        customerName: "Jane Doe",
        products: { product: seededProducts[0]._id, quantity: 2, price: seededProducts[0].Price },
        totalAmount: seededProducts[0].Price * 2,
        paymentStatus: "paid",
        paymentMethod: "creditcard",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        status: "completed"
      },
      {
        customerName: "John Smith",
        products: { product: seededProducts[3]._id, quantity: 1, price: seededProducts[3].Price },
        totalAmount: seededProducts[3].Price * 1,
        paymentStatus: "pending",
        paymentMethod: "banktransfer",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        status: "pending"
      },
      {
        customerName: "Acme Corp",
        products: { product: seededProducts[6]._id, quantity: 3, price: seededProducts[6].Price },
        totalAmount: seededProducts[6].Price * 3,
        paymentStatus: "paid",
        paymentMethod: "creditcard",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        status: "completed"
      },
      {
        customerName: "Tech Hub LLC",
        products: { product: seededProducts[7]._id, quantity: 20, price: seededProducts[7].Price },
        totalAmount: seededProducts[7].Price * 20,
        paymentStatus: "paid",
        paymentMethod: "mpesa",
        invoiceUrl: "https://res.cloudinary.com/dbrvie1kp/image/upload/v1781719010/image/bhbylb7q1p4cronnaks5.png",
        status: "completed"
      }
    ];

    const seededSales = await Sale.insertMany(salesData);
    console.log(`Seeded ${seededSales.length} Sales.`);

    // 11. Seed Stock Transactions
    const stockTransactionData = [
      { product: seededProducts[0]._id, type: "Stock-in", quantity: 100, supplier: suppliers[0]._id },
      { product: seededProducts[1]._id, type: "Stock-out", quantity: 25, supplier: suppliers[0]._id },
      { product: seededProducts[2]._id, type: "Stock-out", quantity: 15, supplier: suppliers[1]._id },
      { product: seededProducts[4]._id, type: "Stock-in", quantity: 50, supplier: suppliers[0]._id },
      { product: seededProducts[5]._id, type: "Stock-out", quantity: 12, supplier: suppliers[2]._id },
      { product: seededProducts[7]._id, type: "Stock-in", quantity: 200, supplier: suppliers[2]._id }
    ];

    const seededStockTransactions = await StockTransaction.insertMany(stockTransactionData);
    console.log(`Seeded ${seededStockTransactions.length} Stock Transactions.`);

    //  Clean up connection
    await mongoose.disconnect();
    console.log("\n Database successfully reset and seeded with rich test data!");
    process.exit(0);

  } catch (error) {
    console.error("Failed to seed database:", error);
    process.exit(1);
  }
};

seedDatabase();