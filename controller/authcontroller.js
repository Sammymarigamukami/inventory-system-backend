const User = require("../models/Usermodel");
const bcrypt = require("bcryptjs");
const generateToken = require("../libs/Tokengenerator");
const Cloudinary = require("../libs/Cloundinary");
const logActivity = require("../libs/logger");

module.exports.signup = async (req, res) => {
  try {
    const { name, email, password, ProfilePic, role } = req.body;
    console.log("Signup request received with data:", { name, email, role });

    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: "Please provide all required fields" });
    }

    // Standardize email to lower case to avoid case-sensitivity issues
    const normalizedEmail = email.toLowerCase().trim();

    const duplicatedUser = await User.findOne({ email: normalizedEmail });
    if (duplicatedUser) {
      return res.status(400).json({ error: "User already exists" });
    }

    // Optional Cloudinary profile picture upload during signup
    let uploadedPicUrl = "";
    if (ProfilePic) {
      try {
        const uploadResponse = await Cloudinary.uploader.upload(ProfilePic, {
          folder: "profile_inventory_system",
        });
        uploadedPicUrl = uploadResponse.secure_url;
      } catch (cloudErr) {
        console.error("Cloudinary upload failed during signup:", cloudErr);
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      email: normalizedEmail,
      password: hashedPassword,
      ProfilePic: uploadedPicUrl,
      role,
    });

    const savedUser = await newUser.save();
    const token = await generateToken(savedUser, res);

    // Activity log non-blocking execution
    logActivity({
      action: "User Signup",
      description: `User ${name} signed up.`,
      entity: "user",
      entityId: savedUser._id,
      userId: savedUser._id,
      ipAddress: req.ip,
    }).catch((err) => console.error("Logging failed during signup:", err));

    return res.status(201).json({
      message: "Signup successful",
      user: {
        id: savedUser._id,
        name: savedUser.name,
        email: savedUser.email,
        role: savedUser.role,
        ProfilePic: savedUser.ProfilePic,
        token,
      },
    });
  } catch (error) {
    console.error("Error during signup:", error.message);
    return res.status(500).json({ error: "Server error during signup" });
  }
};

module.exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = await generateToken(user, res);

    logActivity({
      action: "User Login",
      description: `User ${user.name} logged in.`,
      entity: "user",
      entityId: user._id,
      userId: user._id,
      ipAddress: req.ip,
    }).catch((err) => console.error("Logging failed during login:", err));

    return res.status(200).json({
      message: "Login successful",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        ProfilePic: user.ProfilePic,
        token,
      },
    });
  } catch (error) {
    console.error("Error during login:", error.message);
    return res.status(500).json({ error: "Server error during login" });
  }
};

module.exports.logout = async (req, res) => {
  try {
    res.cookie("Inventorymanagmentsystem", "", {
      httpOnly: true,
      expires: new Date(0),
    });

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.error("Error during logout:", error.message);
    return res.status(500).json({ message: "An error occurred during logout" });
  }
};

module.exports.updateProfile = async (req, res) => {
  try {
    const { ProfilePic } = req.body;
    const userId = req.user?._id;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized: User not authenticated" });
    }

    if (!ProfilePic) {
      return res.status(400).json({ message: "No profile picture provided" });
    }

    const uploadResponse = await Cloudinary.uploader.upload(ProfilePic, {
      folder: "profile_inventory_system",
    });

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { ProfilePic: uploadResponse.secure_url },
      { new: true, runValidators: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    // Log action asynchronously
    logActivity({
      action: "Update Profile",
      description: `User ${updatedUser.name} updated profile picture.`,
      entity: "user",
      entityId: updatedUser._id,
      userId: updatedUser._id,
      ipAddress: req.ip,
    }).catch((err) => console.error("Logging failed during profile update:", err));

    return res.status(200).json({
      message: "Profile updated successfully",
      updatedUser,
    });
  } catch (error) {
    console.error("Error in update profile controller:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

module.exports.staffuser = async (req, res) => {
  try {
    const staffusers = await User.find({ role: "staff" }).select("-password");
    return res.status(200).json(staffusers);
  } catch (error) {
    console.error("Error in get staff controller:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

module.exports.manageruser = async (req, res) => {
  try {
    const managerusers = await User.find({ role: "manager" }).select("-password");
    return res.status(200).json(managerusers);
  } catch (error) {
    console.error("Error in get manager controller:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

module.exports.adminuser = async (req, res) => {
  try {
    const adminusers = await User.find({ role: "admin" }).select("-password");
    return res.status(200).json(adminusers);
  } catch (error) {
    console.error("Error in get admin controller:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

module.exports.removeuser = async (req, res) => {
  try {
    const { UserId } = req.params;

    if (!UserId) {
      return res.status(400).json({ message: "User ID is required" });
    }

    const deletedUser = await User.findByIdAndDelete(UserId);

    if (!deletedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ message: "User deleted successfully" });
  } catch (error) {
    console.error("Error deleting user:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
};