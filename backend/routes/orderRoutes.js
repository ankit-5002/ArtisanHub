import express from "express";
import authMiddleware from "../middleware/authMiddleware.js";
import Order from "../models/Order.js";
import Review from "../models/Review.js";
import Cart from "../models/Cart.js";
import Address from "../models/Address.js";

const router = express.Router();

// Place order (checkout)
router.post("/checkout", authMiddleware, async (req, res) => {
  try {
    const { totalAmount, shippingAddressId, shippingFee = 0, taxAmount = 0, paymentMethod = "cod" } = req.body;

    let cart = await Cart.findOne({ user: req.user.id }).populate("products.product");
    if (!cart || cart.products.length === 0) {
      return res.status(400).json({ message: "Cart is empty" });
    }

    // Resolve shipping address: by id, else default, else reject
    let shippingAddress = null;
    if (shippingAddressId) {
      shippingAddress = await Address.findOne({ _id: shippingAddressId, user: req.user.id });
      if (!shippingAddress) return res.status(400).json({ message: "Invalid shipping address" });
    } else {
      shippingAddress = await Address.findOne({ user: req.user.id, isDefault: true });
      if (!shippingAddress) {
        return res.status(400).json({ message: "No default address set. Add or select an address." });
      }
    }

    // Calculate subtotal and tax amount to ensure consistency
    const subtotal = cart.products.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);
    const calculatedTaxAmount = subtotal * 0.08; // Exact 8% tax without rounding
    const calculatedTotal = subtotal + shippingFee + calculatedTaxAmount;

    // create order number (e.g., AH-YYYYMMDD-XXXX)
    const y = new Date();
    const orderNumber = `AH-${y.getFullYear()}${String(y.getMonth() + 1).padStart(2, "0")}${String(y.getDate()).padStart(2, "0")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    // create order
    const order = new Order({
      orderNumber,
      user: req.user.id,
      items: cart.products.map((p) => ({
        product: p.product._id,
        quantity: p.quantity,
      })),
      totalAmount: totalAmount || calculatedTotal, // Use provided totalAmount or calculated
      paymentMethod: ["online", "cod"].includes(paymentMethod) ? paymentMethod : "cod",
      paymentStatus: paymentMethod === "online" ? "paid" : "pending",
      shippingFee,
      taxAmount: calculatedTaxAmount, // Use calculated tax amount for consistency
      shippingAddress: {
        recipientName: shippingAddress.recipientName,
        phone: shippingAddress.phone,
        line1: shippingAddress.line1,
        line2: shippingAddress.line2,
        city: shippingAddress.city,
        state: shippingAddress.state,
        postalCode: shippingAddress.postalCode,
        country: shippingAddress.country,
        label: shippingAddress.label,
      },
    });

    await order.save();

    // clear cart
    cart.products = [];
    await cart.save();

    // Schedule automatic status updates (non-blocking; fire-and-forget)
    try {
      // Confirmed after 10s
      setTimeout(async () => {
        try {
          const o = await Order.findById(order._id);
          if (!o || (o.status && o.status !== "Processing")) return;
          o.status = "Confirmed";
          o.confirmedAt = new Date();
          await o.save();
        } catch {}
      }, 10 * 1000);

      // Shipped after 20s
      setTimeout(async () => {
        try {
          const o = await Order.findById(order._id);
          if (!o || ["Shipped", "Out for delivery", "Delivered"].includes(o.status)) return;
          o.status = "Shipped";
          o.shippedAt = new Date();
          await o.save();
        } catch {}
      }, 20 * 1000);

      // Out for delivery after 30s
      setTimeout(async () => {
        try {
          const o = await Order.findById(order._id);
          if (!o || ["Out for delivery", "Delivered"].includes(o.status) === true && o.status !== "Shipped") return;
          o.status = "Out for delivery";
          o.outForDeliveryAt = new Date();
          await o.save();
        } catch {}
      }, 30 * 1000);

      // Delivered after 40s
      setTimeout(async () => {
        try {
          const o = await Order.findById(order._id);
          if (!o || o.status === "Delivered") return;
          o.status = "Delivered";
          o.deliveredAt = new Date();
          await o.save();
        } catch {}
      }, 40 * 1000);
    } catch {}

    res.status(201).json(order);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Get user orders
router.get("/", authMiddleware, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.id })
      .populate("items.product")
      .sort({ createdAt: -1 });

    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Get single order detail
// Get current user's reviews with product details
router.get("/my-reviews", authMiddleware, async (req, res) => {
  try {
    const reviews = await Review.find({ user: req.user.id })
      .populate("product")
      .sort({ createdAt: -1 });
    res.json(reviews);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, user: req.user.id })
      .populate("items.product");
    if (!order) return res.status(404).json({ message: "Order not found" });
    res.json(order);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Add or update a review for an item in an order (only after delivered)
router.post("/:id/reviews", authMiddleware, async (req, res) => {
  try {
    const { productId, rating, comment } = req.body;
    if (!(productId && rating)) return res.status(400).json({ message: "productId and rating are required" });

    const order = await Order.findOne({ _id: req.params.id, user: req.user.id }).populate("items.product");
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.status !== "Delivered") return res.status(400).json({ message: "You can review only after delivery" });

    const owned = order.items.some((it) => String(it.product._id) === String(productId));
    if (!owned) return res.status(400).json({ message: "Product not part of this order" });

    const existing = await Review.findOne({ product: productId, user: req.user.id, order: order._id });
    if (existing) {
      existing.rating = rating;
      existing.comment = comment || "";
      await existing.save();

      // Update product aggregate after update too
      try {
        const agg = await Review.aggregate([
          { $match: { product: existing.product } },
          { $group: { _id: "$product", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
        ]);
        if (agg[0]) {
          const Product = (await import("../models/Product.js")).default;
          await Product.findByIdAndUpdate(existing.product, { averageRating: agg[0].avg, reviewCount: agg[0].count });
        }
      } catch {}
      return res.json({ message: "Review updated", review: existing });
    }

    const review = new Review({ product: productId, user: req.user.id, order: order._id, rating, comment: comment || "" });
    await review.save();

    // Update product aggregate
    try {
      const agg = await Review.aggregate([
        { $match: { product: review.product } },
        { $group: { _id: "$product", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
      ]);
      if (agg[0]) {
        const Product = (await import("../models/Product.js")).default;
        await Product.findByIdAndUpdate(review.product, { averageRating: agg[0].avg, reviewCount: agg[0].count });
      }
    } catch {}
    res.status(201).json({ message: "Review added", review });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
