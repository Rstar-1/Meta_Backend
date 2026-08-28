import * as service from "./category.service.js";
import { utils } from "../../../../../shared/index.js";

const { asyncHandler, successResponse } = utils;

const formatCategoryImage = (category, req) => {
  if (!category) return category;
  const protocol = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.get("host");

  if (category.image && (category.image.startsWith("/uploads/") || category.image.startsWith("uploads/"))) {
    const cleanPath = category.image.startsWith("/") ? category.image : `/${category.image}`;
    category.image = `${protocol}://${host}${cleanPath}`;
  }
  if (category.icon !== undefined) {
    delete category.icon;
  }
  return category;
};

const extractUploadFile = (req) => {
  if (req.file) return `/uploads/${req.file.filename}`;
  if (req.files) {
    const fileObj = req.files.image?.[0] || req.files.icon?.[0];
    if (fileObj) return `/uploads/${fileObj.filename}`;
  }
  return null;
};

export const createCategory = asyncHandler(async (req, res) => {
  const userId = req.user ? (req.user.id || req.user._id || req.user.userId) : undefined;
  const data = { 
    ...req.body, 
    createdBy: userId
  };
  delete data.icon;
  const uploadedPath = extractUploadFile(req);
  if (uploadedPath) {
    data.image = uploadedPath;
  }
  try {
    const category = await service.createCategory(data);
    const doc = category.toObject ? category.toObject() : category;
    formatCategoryImage(doc, req);
    return successResponse(res, doc, "Category created", 201);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Category name or slug already exists"
      });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }
    throw error;
  }
});

export const getCategories = asyncHandler(async (req, res) => {
  const categories = await service.getCategories(req.query);
  const formatted = categories.map(cat => {
    const doc = cat.toObject ? cat.toObject() : cat;
    return formatCategoryImage(doc, req);
  });
  return successResponse(res, formatted, "Categories fetched");
});

export const getCategoryById = asyncHandler(async (req, res) => {
  const category = await service.getCategoryById(req.params.id);
  if (category) {
    const doc = category.toObject ? category.toObject() : category;
    formatCategoryImage(doc, req);
    return successResponse(res, doc, "Category fetched");
  }
  return successResponse(res, null, "Category not found");
});

export const updateCategory = asyncHandler(async (req, res) => {
  const data = { ...req.body };
  delete data.icon;
  const uploadedPath = extractUploadFile(req);
  if (uploadedPath) {
    data.image = uploadedPath;
  }
  try {
    const category = await service.updateCategory(req.params.id, data);
    if (category) {
      const doc = category.toObject ? category.toObject() : category;
      formatCategoryImage(doc, req);
      return successResponse(res, doc, "Category updated");
    }
    return successResponse(res, null, "Category not found");
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Category name or slug already exists"
      });
    }
    throw error;
  }
});

export const deleteCategory = asyncHandler(async (req, res) => {
  await service.deleteCategory(req.params.id);
  return successResponse(res, null, "Category deleted");
});

export const seedCategories = asyncHandler(async (req, res) => {
  const userId = req.user ? (req.user.id || req.user._id || req.user.userId) : undefined;
  const count = await service.seedCategories(userId);
  return successResponse(res, { seededCount: count }, "Categories seeded successfully");
});
