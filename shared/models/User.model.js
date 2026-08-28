import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { sanitizeImagePath } from "../utils/imageSanitizer.js";

/* ================= ADDRESS ================= */
const addressSchema = new mongoose.Schema(
  {
    street: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    country: { type: String, trim: true },
    pincode: { type: String, trim: true },
  },
  { _id: false }
);

/* ================= SHOP DETAILS ================= */
const shopDetailsSchema = new mongoose.Schema(
  {
    shopName: { type: String, trim: true },
    businessType: { type: String, trim: true },
    category: { type: String, trim: true },
    gstNumber: {
      type: String,
      trim: true,
      uppercase: true,
      match: [/^[0-9A-Z]{15}$/, "Invalid GST number"],
    },
    panNumber: {
      type: String,
      trim: true,
      uppercase: true,
      match: [/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Invalid PAN number"],
    },
    shopLicenseNumber: { type: String, trim: true },
  },
  { _id: false }
);

/* ================= DOCUMENTS ================= */
const documentsSchema = new mongoose.Schema(
  {
    gstCertificate: String,
    panCard: String,
    shopPhoto: String,
  },
  { _id: false }
);

/* ================= USER ================= */
const userSchema = new mongoose.Schema(
  {
    fullname: { type: String, required: true, trim: true },

    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },

    mobile: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    password: {
      type: String,
      select: false,
      minlength: 6,
    },

    isOtpVerified: { type: Boolean, default: false },

    image: { type: String, default: "", set: sanitizeImagePath },
    address: { type: [addressSchema], default: [] },

    shopDetails: { type: shopDetailsSchema, default: null },
    documents: { type: documentsSchema, default: null },

    customId: {
      type: String,
      trim: true,
      index: true,
    },

    role: { type: String, default: "user" },

    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },

    lastLogin: Date,
    loginAttempts: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false }
);

/* ================= CUSTOM ID GENERATION & MIGRATION ================= */
userSchema.pre("validate", async function () {
  if (this.isActive === undefined && this._doc && this._doc.status !== undefined) {
    this.isActive = Boolean(this._doc.status);
  }
  if (!this.customId || !this.customId.match(/^USER-\d+$/i)) {
    const UserModel = this.constructor || mongoose.model("User");
    const users = await UserModel.find({}, { customId: 1, _id: 1 }).lean();
    let maxNum = 0;
    users.forEach((u) => {
      if (u.customId) {
        const match = u.customId.match(/USER-(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        }
      }
    });
    const nextNum = maxNum + 1;
    this.customId = `USER-${String(nextNum).padStart(3, "0")}`;
  }
});

userSchema.post("init", function (doc) {
  if (doc.isActive === undefined && doc._doc && doc._doc.status !== undefined) {
    doc.isActive = Boolean(doc._doc.status);
  }
  if (!doc.customId && doc._id) {
    doc.customId = `USER-${doc._id.toString().slice(-4).toUpperCase()}`;
  }
});

/* ================= PASSWORD HASH ================= */
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  if (this.password) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

/* ================= SAFE RESPONSE ================= */
userSchema.methods.toJSON = function () {
  const obj = this.toObject();

  delete obj.password;

  if (!obj.customId && obj._id) {
    obj.customId = `USER-${obj._id.toString().slice(-4).toUpperCase()}`;
  }

  if (obj.isActive === undefined) {
    obj.isActive = obj.status !== undefined ? Boolean(obj.status) : true;
  }
  obj.status = obj.isActive;

  if (!obj.shopDetails) obj.shopDetails = {};
  if (!obj.documents) obj.documents = {};

  return obj;
};

export default mongoose.model("User", userSchema);