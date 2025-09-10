import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        quantity: { type: Number, required: true },
      },
    ],
    totalAmount: { type: Number, required: true },
    paymentMethod: { type: String, enum: ["online", "cod"], default: "cod" },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    shippingFee: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    status: { type: String, default: "Processing" }, // Processing -> Confirmed -> Shipped -> Out for delivery -> Delivered
    confirmedAt: { type: Date },
    shippedAt: { type: Date },
    outForDeliveryAt: { type: Date },
    deliveredAt: { type: Date },
    shippingAddress: {
      recipientName: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      postalCode: String,
      country: String,
      label: String,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Order", orderSchema);
 
// Auto-generate orderNumber if missing
orderSchema.pre("save", function (next) {
  if (this.orderNumber) return next();
  const now = new Date();
  const part = Math.random().toString(36).slice(2, 6).toUpperCase();
  this.orderNumber = `AH-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${part}`;
  next();
});
