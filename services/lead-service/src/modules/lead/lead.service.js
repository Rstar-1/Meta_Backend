import { models } from "../../../../../shared/index.js";
const { Lead, User } = models;
import mongoose from "mongoose";

export const transformLeadDoc = (doc) => {
  if (!doc) return doc;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  obj.customId = obj.customId || obj.id;
  obj.id = obj.customId || obj.id;
  obj.isActive = obj.isActive !== undefined ? obj.isActive : true;
  return obj;
};

/**
 * Get leads with optional filter & search
 */
export const getLeads = async (query = {}) => {
  const filter = { isDeleted: { $ne: true } };

  if (query.status) {
    filter.status = query.status;
  }

  if (query.search) {
    const searchRegex = new RegExp(query.search, "i");
    const orConditions = [
      { customId: searchRegex },
      { id: searchRegex },
      { company: searchRegex },
      { mobile: searchRegex },
      { email: searchRegex },
      { location: searchRegex },
      { enquiry: searchRegex },
    ];
    if (mongoose.Types.ObjectId.isValid(query.search)) {
      orConditions.push({ createdBy: query.search });
    }
    filter.$or = orConditions;
  }

  // Sort by newest leads first
  const leads = await Lead.find(filter).sort({ createdAt: -1 });
  return leads.map(transformLeadDoc);
};

/**
 * Get lead by id (supports both MongoDB ObjectId and unique ENQ-XXXX ID)
 */
export const getLeadById = async (id) => {
  const query = mongoose.Types.ObjectId.isValid(id)
    ? { _id: id, isDeleted: { $ne: true } }
    : { $or: [{ customId: id }, { id: id }], isDeleted: { $ne: true } };
  const lead = await Lead.findOne(query);
  return transformLeadDoc(lead);
};

const cleanLeadPayload = (data) => {
  if (!data) return {};
  const payload = { ...data };

  // Remove invalid _id or id strings that are not valid ObjectIds
  if (payload._id && typeof payload._id === "string" && !payload._id.match(/^[0-9a-fA-F]{24}$/)) {
    if (!payload.customId && payload._id.match(/^ENQ-\d+$/i)) payload.customId = payload._id;
    delete payload._id;
  }
  if (payload.id && typeof payload.id === "string" && !payload.id.match(/^[0-9a-fA-F]{24}$/)) {
    if (!payload.customId && payload.id.match(/^ENQ-\d+$/i)) payload.customId = payload.id;
    delete payload.id;
  }
  if (payload.customId && !payload.customId.match(/^ENQ-\d+$/i)) {
    delete payload.customId;
  }

  // Handle common field alias mappings from frontends
  if (!payload.company && (payload.name || payload.fullname || payload.clientName)) {
    payload.company = payload.name || payload.fullname || payload.clientName;
  }
  if (!payload.mobile && (payload.phone || payload.contact || payload.phoneNumber)) {
    payload.mobile = payload.phone || payload.contact || payload.phoneNumber;
  }
  if (!payload.location && (payload.address || payload.city || payload.state || payload.country)) {
    payload.location = payload.address || payload.city || payload.state || payload.country;
  }
  if (!payload.enquiry && (payload.message || payload.query || payload.description || payload.notes || payload.subject || payload.details)) {
    payload.enquiry = payload.message || payload.query || payload.description || payload.notes || payload.subject || payload.details;
  }

  return payload;
};

/**
 * Create a new lead
 */
export const createLead = async (data, userToken = null) => {
  const cleanData = cleanLeadPayload(data);
  let createdBy = cleanData.createdBy;

  // 1. If explicit createdBy provided and it is a valid ObjectId, use it
  if (createdBy && mongoose.Types.ObjectId.isValid(createdBy)) {
    // Already valid ObjectId
  } 
  // 2. If explicit createdBy is a string (e.g. email or mobile), look up User in DB
  else if (createdBy && typeof createdBy === "string") {
    const user = await User.findOne({
      $or: [{ email: createdBy.toLowerCase() }, { mobile: createdBy }]
    });
    if (user) {
      createdBy = user._id;
    } else {
      createdBy = null;
    }
  }

  // 3. Fallback to authenticated user token ID if createdBy is not set or couldn't be resolved
  if (!createdBy && userToken) {
    const userId = userToken.id || userToken._id;
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      createdBy = userId;
    }
  }

  // 4. Fallback to any existing user in DB if still missing
  if (!createdBy || !mongoose.Types.ObjectId.isValid(createdBy)) {
    const defaultUser = await User.findOne({});
    if (defaultUser) {
      createdBy = defaultUser._id;
    } else {
      throw new Error("User ID (createdBy) is required to create a lead.");
    }
  }

  delete cleanData._id;
  delete cleanData.id;

  const lead = await Lead.create({
    ...cleanData,
    createdBy,
  });
  return transformLeadDoc(lead);
};

/**
 * Update an existing lead (supports both MongoDB ObjectId and unique ENQ-XXXX ID)
 */
export const updateLead = async (id, data) => {
  const updateData = cleanLeadPayload(data);
  delete updateData._id;
  delete updateData.id;

  if (updateData.createdBy && !mongoose.Types.ObjectId.isValid(updateData.createdBy)) {
    delete updateData.createdBy;
  }

  const query = mongoose.Types.ObjectId.isValid(id)
    ? { _id: id, isDeleted: { $ne: true } }
    : { $or: [{ customId: id }, { id: id }], isDeleted: { $ne: true } };
  const lead = await Lead.findOneAndUpdate(
    query,
    { $set: updateData },
    { new: true, runValidators: true }
  );
  return transformLeadDoc(lead);
};

/**
 * Soft delete a lead (supports both MongoDB ObjectId and unique ENQ-XXXX ID)
 */
export const deleteLead = async (id) => {
  const query = mongoose.Types.ObjectId.isValid(id)
    ? { _id: id, isDeleted: { $ne: true } }
    : { $or: [{ customId: id }, { id: id }], isDeleted: { $ne: true } };
  const lead = await Lead.findOneAndUpdate(
    query,
    { $set: { isDeleted: true } },
    { new: true }
  );
  return transformLeadDoc(lead);
};
