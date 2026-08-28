import { models } from "../../../../../shared/index.js";
const { Blog, BlogCategory } = models;

export const generateCustomBlogCategoryId = async () => {
  const categories = await BlogCategory.find({}, { customId: 1 }).lean();
  let maxNum = 0;
  categories.forEach((c) => {
    if (c.customId) {
      const match = c.customId.match(/BlogCat-(\d+)/i);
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
  return `BlogCat-${padded}`;
};

export const getBlogCategories = async (query = {}) => {
  const filter = { isDeleted: false };
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === "true";
  }

  const { Category } = models;

  // Aggregate live blog counts by categoryId and legacy category string
  const blogCounts = await Blog.aggregate([
    { $match: { isDeleted: false, isActive: true } },
    {
      $group: {
        _id: { $ifNull: ["$categoryId", "$category"] },
        count: { $sum: 1 },
      },
    },
  ]);

  // Map Category collection IDs to lowercased names if referenced by blogs
  const mainCategories = await Category.find({}, { _id: 1, name: 1 }).lean();
  const categoryIdToName = {};
  mainCategories.forEach((c) => {
    if (c._id && c.name) {
      categoryIdToName[c._id.toString()] = c.name.toLowerCase();
    }
  });

  const countMap = {};
  blogCounts.forEach((item) => {
    if (item._id) {
      const idStr = item._id.toString();
      countMap[idStr] = (countMap[idStr] || 0) + item.count;

      if (typeof item._id === "string") {
        const nameKey = item._id.toLowerCase();
        countMap[nameKey] = (countMap[nameKey] || 0) + item.count;
      }

      if (categoryIdToName[idStr]) {
        const nameKey = categoryIdToName[idStr];
        countMap[nameKey] = (countMap[nameKey] || 0) + item.count;
      }
    }
  });

  // Fetch defined categories from BlogCategory collection
  const categoriesInDb = await BlogCategory.find(filter).sort({ createdAt: -1 });

  const result = [];
  for (const cat of categoriesInDb) {
    const obj = cat.toObject ? cat.toObject() : { ...cat };

    // Auto-assign customId if missing
    if (!obj.customId) {
      const generatedId = await generateCustomBlogCategoryId();
      await BlogCategory.updateOne({ _id: cat._id }, { $set: { customId: generatedId } });
      obj.customId = generatedId;
    }

    const catIdStr = cat._id.toString();
    const catNameKey = (cat.name || "").toLowerCase();
    const liveCount = countMap[catIdStr] || countMap[catNameKey] || 0;
    obj.count = liveCount;

    if (cat.count !== liveCount) {
      await BlogCategory.updateOne({ _id: cat._id }, { $set: { count: liveCount } });
    }

    result.push(obj);
  }

  // Include "All" summary only if explicitly requested (e.g. ?includeAll=true)
  if (query.includeAll === "true") {
    const totalBlogs = await Blog.countDocuments({ isDeleted: false, isActive: true });
    result.unshift({ name: "All", count: totalBlogs });
  }

  return result;
};

export const createBlogCategory = async (data) => {
  if (!data.customId || !data.customId.match(/^BlogCat-\d+$/i)) {
    data.customId = await generateCustomBlogCategoryId();
  }
  return await BlogCategory.create(data);
};

export const getBlogCategoryById = async (id) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }
  return await BlogCategory.findOne(query);
};

export const updateBlogCategory = async (id, data) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }
  return await BlogCategory.findOneAndUpdate(
    query,
    { $set: data },
    { new: true, runValidators: true }
  );
};

export const deleteBlogCategory = async (id) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }
  return await BlogCategory.findOneAndUpdate(
    query,
    { $set: { isDeleted: true } },
    { new: true }
  );
};
