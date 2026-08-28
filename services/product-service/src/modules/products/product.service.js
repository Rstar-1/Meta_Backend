import { models, constants } from "../../../../../shared/index.js";
const { Product } = models;
const { messages } = constants;


export const generateCustomProductId = async () => {
  const products = await Product.find({}, { customId: 1 }).lean();
  let maxNum = 0;
  products.forEach((p) => {
    if (p.customId) {
      const match = p.customId.match(/Prod-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
  });
  const nextNum = maxNum + 1;
  const padded = nextNum.toString().padStart(3, "0");
  return `Prod-${padded}`;
};

const normalizeVariants = (data) => {
  if (data && Array.isArray(data.variants)) {
    data.variants = data.variants.map((v, i) => {
      const varObj = { ...v };
      const padded = (i + 1).toString().padStart(3, "0");
      if (!varObj.customId || !varObj.customId.match(/^var-\d+$/i)) {
        varObj.customId = `var-${padded}`;
      }
      delete varObj.sku;
      delete varObj.id;
      return varObj;
    });
  }
};

export const createProduct = async (data) => {
  if (!data.customId || !data.customId.match(/^Prod-\d+$/i)) {
    data.customId = await generateCustomProductId();
  }
  normalizeVariants(data);
  const product = await Product.create(data);
  return product;
};

export const getProducts = async (query = {}) => {
  const { categoryId, vendorId, search, status } = query;

  const filter = { isDeleted: false };

  if (categoryId) filter.categoryId = categoryId;
  if (vendorId) filter.vendorId = vendorId;
  if (status) filter.status = status;

  if (search) {
    const searchRegex = new RegExp(search, "i");
    filter.$or = [
      { name: searchRegex },
      { customId: searchRegex },
      { sku: searchRegex },
      { productCode: searchRegex }
    ];
  }

  const products = await Product.find(filter)
    .populate("categoryId", "name slug")
    .sort({ createdAt: -1 });

  return products;
};

export const getProductById = async (id) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }

  const product = await Product.findOne(query)
    .populate("categoryId", "name slug")
    .populate("vendorId", "fullname email");

  if (!product) throw new Error(messages.PRODUCT_NOT_FOUND || "Product not found");
  return product;
};

export const updateProduct = async (id, data) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }
  normalizeVariants(data);

  const product = await Product.findOneAndUpdate(
    query,
    { $set: data },
    { new: true }
  );

  if (!product) throw new Error(messages.PRODUCT_NOT_FOUND || "Product not found");
  return product;
};

export const deleteProduct = async (id) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }

  const product = await Product.findOneAndUpdate(
    query,
    { $set: { isDeleted: true } },
    { new: true }
  );

  if (!product) throw new Error(messages.PRODUCT_NOT_FOUND || "Product not found");
  return { success: true, message: "Product deleted" };
};

export const generateCustomProductReviewId = async () => {
  const products = await Product.find({}, { reviews: 1 }).lean();
  let maxNum = 0;
  products.forEach((p) => {
    if (Array.isArray(p.reviews)) {
      p.reviews.forEach((r) => {
        if (r.customId) {
          const match = r.customId.match(/rev-(\d+)/i);
          if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNum) {
              maxNum = num;
            }
          }
        }
      });
    }
  });
  const nextNum = maxNum + 1;
  const padded = nextNum.toString().padStart(3, "0");
  return `rev-${padded}`;
};

export const createProductReview = async (id, reviewData) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }

  const product = await Product.findOne(query);
  if (!product) throw new Error(messages.PRODUCT_NOT_FOUND || "Product not found");

  if (!reviewData.customId || !reviewData.customId.match(/^rev-\d+$/i)) {
    reviewData.customId = await generateCustomProductReviewId();
  }

  product.reviews.push(reviewData);
  await product.save();
  return product;
};
