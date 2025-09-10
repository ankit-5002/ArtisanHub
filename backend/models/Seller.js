import mongoose from "mongoose";

const SellerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    shopName: { type: String, required: true },
    gstin: { type: String, required: true },
    gender: { type: String },
    phone: { type: String },
    dob: { type: String },
    city: { type: String },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorMethod: { type: String, enum: ["app", "sms", null], default: null },
    twoFactorSecret: { type: String, default: null },
    twoFactorSmsCode: { type: String, default: null },
    twoFactorSmsExpiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("Seller", SellerSchema);
