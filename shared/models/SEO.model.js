import mongoose from "mongoose";

const seoSchema = new mongoose.Schema(
  {
    customId: {
      type: String,
      trim: true,
      index: true,
    },
    pageName: {
      type: String,
      required: true,
      trim: true,
    },
    route: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["Published", "Draft"],
      default: "Published",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    priority: {
      type: Number,
      default: 0,
    },
    meta: {
      title: { type: String, trim: true },
      description: { type: String, trim: true },
      keywords: [{ type: String, trim: true }],
      author: { type: String, trim: true },
      language: { type: String, trim: true },
      robots: { type: String, trim: true },
      canonical: { type: String, trim: true },
      themeColor: { type: String, trim: true },
    },
    openGraph: {
      title: { type: String, trim: true },
      description: { type: String, trim: true },
      url: { type: String, trim: true },
      siteName: { type: String, trim: true },
      type: { type: String, trim: true },
      locale: { type: String, trim: true },
      image: {
        url: { type: String, trim: true },
        width: { type: Number },
        height: { type: Number },
        alt: { type: String, trim: true },
      },
    },
    twitter: {
      card: { type: String, trim: true },
      title: { type: String, trim: true },
      description: { type: String, trim: true },
      image: { type: String, trim: true },
      creator: { type: String, trim: true },
    },
    schemaData: {
      type: {
        type: String,
        trim: true,
      },
      name: { type: String, trim: true },
      url: { type: String, trim: true },
      logo: { type: String, trim: true },
    },
    analytics: {
      seoScore: { type: Number, default: 0 },
      lastUpdated: { type: Date },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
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

seoSchema.pre("validate", async function () {
  if (!this.customId || !this.customId.match(/^SEO-\d+$/i)) {
    const SEOModel = this.constructor || mongoose.model("SEO");
    const records = await SEOModel.find({}, { customId: 1, _id: 1 }).lean();
    let maxNum = 0;
    records.forEach((r) => {
      if (r.customId) {
        const match = r.customId.match(/SEO-(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        }
      }
    });
    const nextNum = maxNum + 1;
    this.customId = `SEO-${String(nextNum).padStart(3, "0")}`;
  }
});

export default mongoose.model("SEO", seoSchema);
