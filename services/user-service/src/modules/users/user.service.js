import { utils, constants, models } from "../../../../../shared/index.js";

const { messages } = constants;
const { User, Role } = models;
const { parseAddress, validateRole, mergeObjects } = utils;

export const transformUserDoc = (userDoc) => {
  if (!userDoc) return userDoc;
  const obj = typeof userDoc.toObject === "function" ? userDoc.toObject() : { ...userDoc };
  obj.customId = obj.customId || obj.id || obj._id;
  obj.id = obj.customId || obj._id;
  if (obj.isActive !== undefined) {
    obj.status = obj.isActive;
  } else if (obj.status !== undefined) {
    obj.isActive = Boolean(obj.status);
  } else {
    obj.isActive = true;
    obj.status = true;
  }
  return obj;
};

export const getUsers = async (query = {}) => {
  const { role, status, isActive, search, page = 1, limit = 20 } = query;
  
  const filter = { isDeleted: false };
  
  if (role) filter.role = role;

  const targetStatus = isActive !== undefined ? isActive : status;
  if (targetStatus !== undefined) {
    if (targetStatus === "true" || targetStatus === "active" || targetStatus === "Active" || targetStatus === true) {
      filter.isActive = true;
    } else if (targetStatus === "false" || targetStatus === "inactive" || targetStatus === "Inactive" || targetStatus === false) {
      filter.isActive = false;
    }
  }

  if (search) {
    filter.$or = [
      { customId: { $regex: search, $options: "i" } },
      { fullname: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { mobile: { $regex: search, $options: "i" } },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);

  const users = await User.find(filter)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit));

  const total = await User.countDocuments(filter);

  return {
    users: users.map(transformUserDoc),
    pagination: {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      totalPages: Math.ceil(total / parseInt(limit))
    }
  };
};

export const getUserById = async (id) => {
  const isMongoId = Boolean(id && typeof id === "string" && id.match(/^[0-9a-fA-F]{24}$/));
  const query = isMongoId
    ? { _id: id, isDeleted: false }
    : { $or: [{ customId: id }, { _id: id }], isDeleted: false };
  const user = await User.findOne(query);
  if (!user) throw new Error(messages.USER_NOT_FOUND);
  return transformUserDoc(user);
};

export const updateUser = async (id, data) => {
  const isMongoId = Boolean(id && typeof id === "string" && id.match(/^[0-9a-fA-F]{24}$/));
  const query = isMongoId
    ? { _id: id, isDeleted: false }
    : { $or: [{ customId: id }, { _id: id }], isDeleted: false };
  const user = await User.findOne(query);

  if (!user) throw new Error(messages.USER_NOT_FOUND);

  if (data.fullname) user.fullname = data.fullname;
  if (data.name) user.fullname = data.name;
  if (data.email) user.email = data.email;
  if (data.mobile) user.mobile = data.mobile;
  if (data.image !== undefined) user.image = data.image;

  if (data.role) user.role = await validateRole(data.role);

  if (data.isActive !== undefined) {
    if (typeof data.isActive === "string") {
      user.isActive = data.isActive.toLowerCase() === "active" || data.isActive === "true";
    } else {
      user.isActive = Boolean(data.isActive);
    }
  } else if (data.status !== undefined) {
    if (typeof data.status === "string") {
      user.isActive = data.status.toLowerCase() === "active" || data.status === "true";
    } else {
      user.isActive = Boolean(data.status);
    }
  }

  if (data.password) user.password = data.password;

  if (data.address) user.address = parseAddress(data.address);

  if (data.shopDetails) {
    user.shopDetails = mergeObjects(user.shopDetails, data.shopDetails);
  }

  if (data.documents) {
    user.documents = mergeObjects(user.documents, data.documents);
  }

  await user.save();

  return transformUserDoc(user);
};
