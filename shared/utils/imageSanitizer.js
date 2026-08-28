import fs from "fs";
import path from "path";

const BASE_URL = process.env.BASE_URL || process.env.IMAGE_BASE_URL || "http://localhost:3000";

export const getUploadDir = () => {
  let current = process.cwd();
  while (current && current !== path.parse(current).root) {
    if (fs.existsSync(path.join(current, "services")) && fs.existsSync(path.join(current, "shared"))) {
      const rootUploads = path.join(current, "uploads");
      if (!fs.existsSync(rootUploads)) fs.mkdirSync(rootUploads, { recursive: true });
      return rootUploads;
    }
    current = path.dirname(current);
  }
  const fallback = path.join(process.cwd(), "uploads");
  if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
  return fallback;
};

export const sanitizeImagePath = (val) => {
  if (!val) return "";
  if (typeof val !== "string") return val;
  let cleaned = val.trim();

  // Discard client-side blob URLs
  if (cleaned.startsWith("blob:") || cleaned.includes("blob:http")) {
    return "";
  }

  // 1. Convert base64 image strings to saved files in uploads directory
  if (cleaned.startsWith("data:image/")) {
    try {
      const match = cleaned.match(/^data:image\/([a-zA-Z0-9-+.]+);base64,(.+)$/);
      if (match) {
        let ext = match[1].toLowerCase();
        if (ext === "jpeg") ext = "jpg";
        if (ext === "svg+xml") ext = "svg";
        const base64Data = match[2];
        const buffer = Buffer.from(base64Data, "base64");
        const uploadDir = getUploadDir();
        const filename = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
        const filePath = path.join(uploadDir, filename);
        fs.writeFileSync(filePath, buffer);
        return `${BASE_URL}/uploads/${filename}`;
      }
    } catch (err) {
      console.error("Error saving base64 image:", err);
    }
  }

  // 2. Already full URL matching http:// or https://
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
    return cleaned;
  }

  // 3. Normalize relative upload paths
  cleaned = cleaned.replace(/^localhost:\/\//i, "/");
  if (cleaned.startsWith("/uploads/")) {
    return `${BASE_URL}${cleaned}`;
  }
  if (cleaned.startsWith("uploads/")) {
    return `${BASE_URL}/${cleaned}`;
  }
  if (cleaned.startsWith("/")) {
    return `${BASE_URL}/uploads${cleaned}`;
  }
  if (cleaned) {
    return `${BASE_URL}/uploads/${cleaned}`;
  }

  return cleaned;
};

export const sanitizeImages = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((v) => sanitizeImagePath(v)).filter(Boolean);
  }
  if (typeof val === "string") {
    const res = sanitizeImagePath(val);
    return res ? [res] : [];
  }
  return [];
};
