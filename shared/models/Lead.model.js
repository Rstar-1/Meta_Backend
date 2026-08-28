import mongoose from "mongoose";

const leadSchema = new mongoose.Schema(
  {
    customId: {
      type: String,
      trim: true,
      index: true,
    },
    company: {
      type: String,
      default: "N/A",
      trim: true,
    },
    mobile: {
      type: String,
      default: "N/A",
      trim: true,
    },
    email: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    location: {
      type: String,
      default: "N/A",
      trim: true,
    },
    enquiry: {
      type: String,
      default: "N/A",
      trim: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Reviewed", "Approved"],
      default: "Pending",
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Pre-validate hook to generate Enquiry customId if not present or invalid
leadSchema.pre("validate", async function () {
  if (!this.customId || !this.customId.match(/^ENQ-\d+$/i)) {
    const LeadModel = this.constructor || mongoose.model("Lead");
    const leads = await LeadModel.find({}, { customId: 1, id: 1 }).lean();
    let maxNum = 0;
    leads.forEach((l) => {
      const cid = l.customId || l.id;
      if (cid) {
        const match = cid.match(/ENQ-(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        }
      }
    });
    const nextNum = maxNum + 1;
    this.customId = `ENQ-${String(nextNum).padStart(3, "0")}`;
  }
});

export default mongoose.model("Lead", leadSchema);
