import { models } from "../../../../../shared/index.js";
const { SEO } = models;

export const transformSeoDoc = (doc) => {
  if (!doc) return doc;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  obj.customId = obj.customId || obj.id || obj._id;
  obj.id = obj.customId || obj._id;
  obj.isActive = obj.isActive !== undefined ? obj.isActive : true;
  if (typeof obj.status === "boolean") {
    obj.status = obj.status ? "Published" : "Draft";
  } else if (!obj.status) {
    obj.status = "Published";
  }
  return obj;
};

const buildSeoQuery = (id) => {
  const isMongoId = Boolean(id && typeof id === "string" && id.match(/^[0-9a-fA-F]{24}$/));
  if (isMongoId) {
    return { _id: id, isDeleted: false };
  }
  return {
    isDeleted: false,
    $or: [{ customId: id }, { _id: id }]
  };
};

export const getSEORecords = async (query = {}) => {
  const filter = { isDeleted: false };
  if (query.status !== undefined) {
    if (query.status === "true" || query.status === "false") {
      filter.isActive = query.status === "true";
    } else {
      filter.status = new RegExp(`^${query.status}$`, "i");
    }
  }
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === "true" || query.isActive === true;
  }
  const records = await SEO.find(filter).sort({ priority: 1 });
  return records.map(transformSeoDoc);
};

export const getSEORecordByRoute = async (route) => {
  const record = await SEO.findOne({ route, isDeleted: false });
  return transformSeoDoc(record);
};

export const getSEORecordById = async (id) => {
  const record = await SEO.findOne(buildSeoQuery(id));
  return transformSeoDoc(record);
};

const calculateSeoScore = (data) => {
  let score = 0;
  
  // Meta Title: max 20
  if (data.meta?.title) {
    score += 10;
    const len = data.meta.title.length;
    if (len >= 30 && len <= 65) {
      score += 10;
    } else {
      score += 5;
    }
  }
  
  // Meta Description: max 20
  if (data.meta?.description) {
    score += 10;
    const len = data.meta.description.length;
    if (len >= 120 && len <= 160) {
      score += 10;
    } else {
      score += 5;
    }
  }

  // Keywords: max 10
  if (data.meta?.keywords && data.meta.keywords.length > 0) {
    score += 10;
  }

  // Canonical: max 10
  if (data.meta?.canonical) {
    score += 10;
  }

  // OG: max 20
  if (data.openGraph?.title) score += 10;
  if (data.openGraph?.description) score += 5;
  if (data.openGraph?.image?.url) score += 5;

  // Twitter: max 10
  if (data.twitter?.title) score += 5;
  if (data.twitter?.description || data.twitter?.image) score += 5;

  // Schema: max 10
  if (data.schemaData?.type) score += 5;
  if (data.schemaData?.name || data.schemaData?.url) score += 5;

  return Math.min(100, score);
};

const cleanSeoPayload = (data) => {
  const payload = { ...data };
  if (payload._id && typeof payload._id === "string" && !payload._id.match(/^[0-9a-fA-F]{24}$/)) {
    if (!payload.customId && payload._id.match(/^SEO-\d+$/i)) payload.customId = payload._id;
    delete payload._id;
  }
  if (payload.id && typeof payload.id === "string" && !payload.id.match(/^[0-9a-fA-F]{24}$/)) {
    if (!payload.customId && payload.id.match(/^SEO-\d+$/i)) payload.customId = payload.id;
    delete payload.id;
  }
  if (payload.customId && !payload.customId.match(/^SEO-\d+$/i)) {
    delete payload.customId;
  }
  return payload;
};

export const createSEORecord = async (data) => {
  const cleanData = cleanSeoPayload(data);
  const score = calculateSeoScore(cleanData);
  cleanData.analytics = {
    seoScore: score,
    lastUpdated: new Date()
  };

  if (typeof cleanData.status === "boolean") {
    cleanData.isActive = cleanData.status;
    cleanData.status = cleanData.status ? "Published" : "Draft";
  }

  const record = await SEO.create(cleanData);
  return transformSeoDoc(record);
};

export const updateSEORecord = async (id, data) => {
  const cleanData = cleanSeoPayload(data);
  delete cleanData._id;
  const score = calculateSeoScore(cleanData);
  cleanData.analytics = {
    seoScore: score,
    lastUpdated: new Date()
  };

  if (typeof cleanData.status === "boolean") {
    cleanData.isActive = cleanData.status;
    cleanData.status = cleanData.status ? "Published" : "Draft";
  }

  const record = await SEO.findOneAndUpdate(
    buildSeoQuery(id),
    { $set: cleanData },
    { new: true, runValidators: true }
  );
  return transformSeoDoc(record);
};

export const deleteSEORecord = async (id) => {
  const record = await SEO.findOneAndUpdate(
    buildSeoQuery(id),
    { $set: { isDeleted: true } },
    { new: true }
  );
  return transformSeoDoc(record);
};
