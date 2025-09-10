import express from "express";
import authMiddleware from "../middleware/authMiddleware.js";
import Address from "../models/Address.js";

const router = express.Router();

// Create address
router.post("/", authMiddleware, async (req, res) => {
  try {
    const payload = { ...req.body, user: req.user.id };

    // If setting default, unset others
    if (payload.isDefault) {
      await Address.updateMany({ user: req.user.id }, { $set: { isDefault: false } });
    }

    const address = await Address.create(payload);
    res.status(201).json(address);
  } catch (err) {
    console.error("Create address error", err);
    res.status(500).json({ message: "Server error" });
  }
});

// List addresses
router.get("/", authMiddleware, async (req, res) => {
  try {
    const addresses = await Address.find({ user: req.user.id }).sort({ isDefault: -1, updatedAt: -1 });
    res.json(addresses);
  } catch (err) {
    console.error("List address error", err);
    res.status(500).json({ message: "Server error" });
  }
});

// Update address
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const payload = { ...req.body };

    // Ensure ownership
    const address = await Address.findOne({ _id: id, user: req.user.id });
    if (!address) return res.status(404).json({ message: "Address not found" });

    if (payload.isDefault) {
      await Address.updateMany({ user: req.user.id }, { $set: { isDefault: false } });
    }

    Object.assign(address, payload);
    await address.save();

    res.json(address);
  } catch (err) {
    console.error("Update address error", err);
    res.status(500).json({ message: "Server error" });
  }
});

// Delete address
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const address = await Address.findOneAndDelete({ _id: id, user: req.user.id });
    if (!address) return res.status(404).json({ message: "Address not found" });
    res.json({ success: true });
  } catch (err) {
    console.error("Delete address error", err);
    res.status(500).json({ message: "Server error" });
  }
});

// Set default
router.post("/:id/default", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const address = await Address.findOne({ _id: id, user: req.user.id });
    if (!address) return res.status(404).json({ message: "Address not found" });
    await Address.updateMany({ user: req.user.id }, { $set: { isDefault: false } });
    address.isDefault = true;
    await address.save();
    res.json(address);
  } catch (err) {
    console.error("Set default address error", err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;


