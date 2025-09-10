// import express from "express";
// import { signup, login } from "../controllers/authController.js";

// const router = express.Router();

// router.post("/signup", signup);
// router.post("/login", login);

// export default router;


import express from "express";
import { signup, login } from "../controllers/authController.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Seller from "../models/Seller.js";
import authMiddleware from "../middleware/authMiddleware.js";
import speakeasy from "speakeasy";
import qrcode from "qrcode";

const router = express.Router();

// Auth
router.post("/signup", signup);
router.post("/login", login);

// Get current profile
router.get("/me", authMiddleware, async (req, res) => {
  try {
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const doc = await Model.findById(id).select("-password");
    if (!doc) return res.status(404).json({ message: "Account not found" });
    res.json({ user: { ...doc.toObject(), role } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Update current profile
router.put("/me", authMiddleware, async (req, res) => {
  try {
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const updatable = ["name", "gender", "phone", "dob", "city", "shopName", "gstin"]; // subset allowed
    const update = {};
    updatable.forEach((k) => {
      if (req.body[k] !== undefined) update[k] = req.body[k];
    });
    const doc = await Model.findByIdAndUpdate(id, update, { new: true }).select("-password");
    if (!doc) return res.status(404).json({ message: "Account not found" });
    res.json({ user: { ...doc.toObject(), role } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Delete current account
router.delete("/me", authMiddleware, async (req, res) => {
  try {
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    await Model.findByIdAndDelete(id);
    res.json({ message: "Account deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 2FA (TOTP) - begin setup: returns otpauth URL and QR image data
router.post("/2fa/totp/setup", authMiddleware, async (req, res) => {
  try {
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const account = await Model.findById(id);
    if (!account) return res.status(404).json({ message: "Account not found" });

    const secret = speakeasy.generateSecret({ length: 20, name: `ArtisanHub (${account.email})` });
    account.twoFactorSecret = secret.base32;
    await account.save();

    const otpauth = secret.otpauth_url;
    const qr = await qrcode.toDataURL(otpauth);
    res.json({ otpauthUrl: otpauth, qrCodeDataUrl: qr });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 2FA (TOTP) - verify & enable
router.post("/2fa/totp/verify", authMiddleware, async (req, res) => {
  try {
    const { token } = req.body || {};
    if (!token) return res.status(400).json({ message: "Token required" });
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const account = await Model.findById(id);
    if (!account || !account.twoFactorSecret) return res.status(400).json({ message: "No pending setup" });

    const ok = speakeasy.totp.verify({ secret: account.twoFactorSecret, encoding: "base32", token, window: 1 });
    if (!ok) return res.status(400).json({ message: "Invalid code" });

    account.twoFactorEnabled = true;
    account.twoFactorMethod = "app";
    await account.save();
    res.json({ message: "Two-factor authentication enabled" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 2FA - disable
router.post("/2fa/disable", authMiddleware, async (req, res) => {
  try {
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const account = await Model.findById(id);
    if (!account) return res.status(404).json({ message: "Account not found" });
    account.twoFactorEnabled = false;
    account.twoFactorMethod = null;
    account.twoFactorSecret = null;
    account.twoFactorSmsCode = null;
    account.twoFactorSmsExpiresAt = null;
    await account.save();
    res.json({ message: "Two-factor authentication disabled" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 2FA (SMS) - send code (for demo, we just log it and return ok)
router.post("/2fa/sms/send", authMiddleware, async (req, res) => {
  try {
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const account = await Model.findById(id);
    if (!account) return res.status(404).json({ message: "Account not found" });
    if (!account.phone) return res.status(400).json({ message: "Phone number not set in profile" });

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expires = new Date(Date.now() + 5 * 60 * 1000);
    account.twoFactorSmsCode = code;
    account.twoFactorSmsExpiresAt = expires;
    await account.save();
    console.log(`2FA SMS code for ${account.email}: ${code}`);
    res.json({ message: "Verification code sent" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 2FA (SMS) - verify & enable
router.post("/2fa/sms/verify", authMiddleware, async (req, res) => {
  try {
    const { code } = req.body || {};
    if (!code) return res.status(400).json({ message: "Code required" });
    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const account = await Model.findById(id);
    if (!account || !account.twoFactorSmsCode) return res.status(400).json({ message: "No pending code" });
    if (account.twoFactorSmsExpiresAt && account.twoFactorSmsExpiresAt < new Date()) {
      return res.status(400).json({ message: "Code expired" });
    }
    if (account.twoFactorSmsCode !== code) return res.status(400).json({ message: "Invalid code" });
    account.twoFactorEnabled = true;
    account.twoFactorMethod = "sms";
    account.twoFactorSmsCode = null;
    account.twoFactorSmsExpiresAt = null;
    await account.save();
    res.json({ message: "Two-factor authentication enabled" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});
// Change password
router.post("/change-password", authMiddleware, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "currentPassword and newPassword are required" });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters" });
    }

    const { id, role } = req.user;
    const Model = role === "craftsman" ? Seller : User;
    const account = await Model.findById(id);
    if (!account) return res.status(404).json({ message: "Account not found" });

    const matches = await bcrypt.compare(currentPassword, account.password);
    if (!matches) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const sameAsOld = await bcrypt.compare(newPassword, account.password);
    if (sameAsOld) {
      return res.status(400).json({ message: "New password must be different from current password" });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    account.password = hashed;
    await account.save();

    res.json({ message: "Password updated successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
