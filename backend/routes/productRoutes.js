import express from "express";
import Product from "../models/Product.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// 👉 Add a new product (Craftsman only)
router.post("/", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "craftsman") {
      return res.status(403).json({ message: "Only craftsmen can add products" });
    }

    const { name, price, category, artisan, image, description } = req.body;

    const product = new Product({
      name,
      price,
      category,
      artisan,
      image,
      description,
    });

    await product.save();

    res.status(201).json({ message: "Product added successfully", product });
  } catch (err) {
    console.error("Error saving product:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// 👉 Get all products (Marketplace page)
router.get("/", async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 }); // newest first
    res.status(200).json(products);
  } catch (err) {
    console.error("Error fetching products:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// 👉 Get single product by ID (optional, for product detail page)
router.get("/:id", async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }
    res.status(200).json(product);
  } catch (err) {
    console.error("Error fetching product:", err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
