import { models } from "../../../../../shared/index.js";
const { Blog, Category, BlogCategory } = models;

export const generateCustomBlogId = async () => {
  const blogs = await Blog.find({}, { customId: 1 }).lean();
  let maxNum = 1000;
  blogs.forEach((b) => {
    if (b.customId) {
      const match = b.customId.match(/BLOG-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
  });
  return `BLOG-${maxNum + 1}`;
};

export const calculateReadTime = (data) => {
  let combinedText = "";
  if (data.summary) combinedText += " " + data.summary;
  if (data.description) combinedText += " " + data.description;
  if (data.content) {
    if (typeof data.content === "string") {
      combinedText += " " + data.content;
    } else if (typeof data.content === "object") {
      if (Array.isArray(data.content.intro)) combinedText += " " + data.content.intro.join(" ");
      if (Array.isArray(data.content.sections)) {
        combinedText += " " + data.content.sections.map((s) => `${s.title || ""} ${s.text || ""}`).join(" ");
      }
      if (data.content.outro) combinedText += " " + data.content.outro;
    }
  }
  const wordCount = combinedText.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(wordCount / 200));
  return `${minutes} min read`;
};

export const generateSchemaPosting = (blog) => {
  if (blog.schemaPosting && Object.keys(blog.schemaPosting).length > 0) {
    return blog.schemaPosting;
  }
  const authorName = (blog.createdBy && blog.createdBy.name) ? blog.createdBy.name : "Ashmita Enterprises";
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": blog.name || blog.title,
    "image": blog.image || (blog.images && blog.images[0]) || "",
    "datePublished": blog.createdAt || blog.datePublished || new Date(),
    "dateModified": blog.updatedAt || blog.dateModified || blog.createdAt || new Date(),
    "author": {
      "@type": "Person",
      "name": authorName,
    },
    "publisher": {
      "@type": "Organization",
      "name": "Ashmita Enterprises",
      "logo": {
        "@type": "ImageObject",
        "url": "https://www.ashmitaenterprises.co.in/sobo_logo.webp",
      },
    },
    "description": blog.description || blog.summary,
  };
};

export const generateSchemaBreadcrumb = (blog) => {
  if (blog.schemaBreadcrumb && Object.keys(blog.schemaBreadcrumb).length > 0) {
    return blog.schemaBreadcrumb;
  }
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": "https://www.ashmitaenterprises.co.in/home",
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": "Blog",
        "item": "https://www.ashmitaenterprises.co.in/blog",
      },
      {
        "@type": "ListItem",
        "position": 3,
        "name": blog.name || blog.title,
        "item": blog.shareLink || `https://www.ashmitaenterprises.co.in/blog-detail/${blog.slug || blog.customId || blog._id}`,
      },
    ],
  };
};

export const transformBlogDoc = (doc) => {
  if (!doc) return null;
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  obj.id = obj.customId || obj._id;
  obj.name = obj.name || obj.title;
  obj.title = obj.name || obj.title;
  if (obj.content && Array.isArray(obj.content.sections)) {
    obj.content.sections = obj.content.sections.map((sec, i) => {
      const sectionObj = { ...sec };
      sectionObj.customId = sectionObj.customId || sectionObj.id || `sec-${i + 1}`;
      delete sectionObj.id;
      return sectionObj;
    });
  }
  if (obj.categoryId && typeof obj.categoryId === "object" && obj.categoryId.name) {
    obj.category = obj.categoryId.name;
  }
  if (Array.isArray(obj.reviews)) {
    obj.reviews = obj.reviews.map((rev) => ({
      ...rev,
      customId: rev.customId || (rev._id ? `rev-${rev._id.toString().slice(-4)}` : "rev-000"),
      isActive: rev.isActive !== undefined ? rev.isActive : true,
      isDeleted: rev.isDeleted !== undefined ? rev.isDeleted : false,
    }));
  }
  obj.blogPostingSchema = generateSchemaPosting(obj);
  obj.breadcrumbSchema = generateSchemaBreadcrumb(obj);
  return obj;
};

export const getBlogs = async (query = {}) => {
  const filter = { isDeleted: false };

  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === "true";
  } else {
    filter.isActive = true;
  }

  if (query.category && query.category.toLowerCase() !== "all") {
    filter.category = new RegExp(`^${query.category}$`, "i");
  }

  if (query.tag) {
    filter.tag = new RegExp(query.tag, "i");
  }

  const searchTerm = query.search || query.q;
  if (searchTerm) {
    const searchRegex = new RegExp(searchTerm, "i");
    filter.$or = [
      { name: searchRegex },
      { title: searchRegex },
      { summary: searchRegex },
      { description: searchRegex },
      { keywords: searchRegex },
      { category: searchRegex },
      { tag: searchRegex },
    ];
  }

  const page = parseInt(query.page) || 1;
  const limit = parseInt(query.limit) || 10;
  const skip = (page - 1) * limit;

  const total = await Blog.countDocuments(filter);
  const blogs = await Blog.find(filter)
    .populate("categoryId", "name slug icon description count")
    .populate("createdBy", "name email avatar role")
    .populate("reviews.createdBy", "name avatar")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  const formattedBlogs = blogs.map(transformBlogDoc);

  return {
    blogs: formattedBlogs,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getBlogBySlug = async (slug) => {
  const blog = await Blog.findOne({ slug, isDeleted: false })
    .populate("categoryId", "name slug icon description count")
    .populate("createdBy", "name email avatar role")
    .populate("reviews.createdBy", "name avatar");

  if (!blog) return null;

  const formatted = transformBlogDoc(blog);

  // Fetch related posts in same category
  const related = await Blog.find({
    category: blog.category,
    _id: { $ne: blog._id },
    isDeleted: false,
    isActive: true,
  })
    .populate("createdBy", "name email avatar role")
    .sort({ createdAt: -1 })
    .limit(3);

  formatted.relatedPosts = related.map(transformBlogDoc);
  return formatted;
};

export const getBlogById = async (id) => {
  let blog = null;
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    blog = await Blog.findOne({ _id: id, isDeleted: false })
      .populate("categoryId", "name slug icon description count")
      .populate("createdBy", "name email avatar role")
      .populate("reviews.createdBy", "name avatar");
  }
  if (!blog) {
    blog = await Blog.findOne({ customId: id, isDeleted: false })
      .populate("categoryId", "name slug icon description count")
      .populate("createdBy", "name email avatar role")
      .populate("reviews.createdBy", "name avatar");
  }
  if (!blog) return null;
  return transformBlogDoc(blog);
};

const normalizeContentSections = (data) => {
  if (data && data.content && Array.isArray(data.content.sections)) {
    data.content.sections = data.content.sections.map((sec, i) => {
      const sectionObj = { ...sec };
      sectionObj.customId = sectionObj.customId || sectionObj.id || `sec-${i + 1}`;
      delete sectionObj.id;
      return sectionObj;
    });
  }
};

export const createBlog = async (data) => {
  if (!data.name && data.title) {
    data.name = data.title;
  }
  if (!data.title && data.name) {
    data.title = data.name;
  }
  if (!data.customId || !data.customId.match(/^BLOG-\d+$/i)) {
    data.customId = await generateCustomBlogId();
  }
  normalizeContentSections(data);
  data.readTime = calculateReadTime(data);

  let catIdToUse = data.categoryId;
  const categoryName = data.category || (typeof data.categoryId === "string" && !data.categoryId.match(/^[0-9a-fA-F]{24}$/) ? data.categoryId : null);

  if (categoryName) {
    const slug = categoryName.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
    let catDoc = await BlogCategory.findOneAndUpdate(
      { name: new RegExp(`^${categoryName}$`, "i") },
      {
        $setOnInsert: { name: categoryName, slug },
        $inc: { count: 1 },
      },
      { upsert: true, new: true }
    );
    if (!catDoc) {
      catDoc = await Category.findOneAndUpdate(
        { name: new RegExp(`^${categoryName}$`, "i") },
        {
          $setOnInsert: { name: categoryName, slug },
          $inc: { count: 1 },
        },
        { upsert: true, new: true }
      );
    }
    if (catDoc) {
      catIdToUse = catDoc._id;
    }
  } else if (catIdToUse && typeof catIdToUse === "string" && catIdToUse.match(/^[0-9a-fA-F]{24}$/)) {
    await Category.findByIdAndUpdate(catIdToUse, { $inc: { count: 1 } });
    await BlogCategory.findByIdAndUpdate(catIdToUse, { $inc: { count: 1 } });
  }

  if (catIdToUse) {
    data.categoryId = catIdToUse;
  }

  const blog = await Blog.create(data);
  return transformBlogDoc(blog);
};

export const updateBlog = async (id, data) => {
  if (!data.name && data.title) {
    data.name = data.title;
  }
  if (!data.title && data.name) {
    data.title = data.name;
  }
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }
  normalizeContentSections(data);

  if (data.category && !data.categoryId) {
    const categoryName = data.category;
    const slug = categoryName.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
    let catDoc = await Category.findOneAndUpdate(
      { name: new RegExp(`^${categoryName}$`, "i") },
      { $setOnInsert: { name: categoryName, slug } },
      { upsert: true, new: true }
    );
    if (!catDoc) {
      catDoc = await BlogCategory.findOneAndUpdate(
        { name: new RegExp(`^${categoryName}$`, "i") },
        { $setOnInsert: { name: categoryName, slug } },
        { upsert: true, new: true }
      );
    }
    if (catDoc) {
      data.categoryId = catDoc._id;
    }
  }

  if (data.summary !== undefined || data.description !== undefined || data.content !== undefined) {
    const existing = await Blog.findOne(query);
    if (existing) {
      const merged = { ...existing.toObject(), ...data };
      data.readTime = calculateReadTime(merged);
    }
  }

  const blog = await Blog.findOneAndUpdate(query, { $set: data }, { new: true, runValidators: true })
    .populate("categoryId", "name slug icon description count")
    .populate("createdBy", "name email avatar role")
    .populate("reviews.createdBy", "name avatar");

  if (!blog) return null;
  return transformBlogDoc(blog);
};

export const deleteBlog = async (id) => {
  let query = { isDeleted: false };
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = id;
  } else {
    query.customId = id;
  }

  const blog = await Blog.findOneAndUpdate(query, { $set: { isDeleted: true } }, { new: true });
  if (!blog) return null;

  if (blog.categoryId) {
    await Category.findByIdAndUpdate(blog.categoryId, { $inc: { count: -1 } });
    await BlogCategory.findByIdAndUpdate(blog.categoryId, { $inc: { count: -1 } });
  }

  return blog;
};

export const generateCustomReviewId = async () => {
  const blogs = await Blog.find({}, { reviews: 1 }).lean();
  let maxNum = 0;
  blogs.forEach((b) => {
    if (Array.isArray(b.reviews)) {
      b.reviews.forEach((r) => {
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

export const addReview = async (blogId, userId, reviewData) => {
  let query = { isDeleted: false };
  if (blogId.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = blogId;
  } else {
    query.customId = blogId;
  }

  const customId = reviewData.customId || (await generateCustomReviewId());

  const review = {
    customId,
    createdBy: userId,
    comment: reviewData.comment,
    rating: Number(reviewData.rating),
    isActive: reviewData.isActive !== undefined ? reviewData.isActive : true,
    isDeleted: false,
  };

  const blog = await Blog.findOneAndUpdate(
    query,
    { $push: { reviews: review } },
    { new: true, runValidators: true }
  )
    .populate("createdBy", "name email avatar role")
    .populate("reviews.createdBy", "name avatar");

  if (!blog) return null;
  return transformBlogDoc(blog);
};

export const deleteReview = async (blogId, reviewId, userId) => {
  let query = { isDeleted: false };
  if (blogId.match(/^[0-9a-fA-F]{24}$/)) {
    query._id = blogId;
  } else {
    query.customId = blogId;
  }

  const isObjectId = Boolean(reviewId.match(/^[0-9a-fA-F]{24}$/));
  const pullFilter = isObjectId ? { _id: reviewId } : { customId: reviewId };
  if (userId) {
    pullFilter.createdBy = userId;
  }

  const blog = await Blog.findOneAndUpdate(
    query,
    { $pull: { reviews: pullFilter } },
    { new: true }
  )
    .populate("createdBy", "name email avatar role")
    .populate("reviews.createdBy", "name avatar");

  if (!blog) return null;
  return transformBlogDoc(blog);
};
