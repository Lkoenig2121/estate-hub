import multer from "multer";
import { ALLOWED_DOCUMENT_TYPES, ALLOWED_IMAGE_TYPES } from "../integrations/storage";
import { badRequest } from "../lib/errors";

const MB = 1024 * 1024;

function uploader(allowed: string[], maxBytes: number, maxFiles: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: maxFiles, fields: 40 },
    fileFilter: (_req, file, cb) => {
      if (allowed.includes(file.mimetype)) cb(null, true);
      else cb(badRequest(`Unsupported file type: ${file.mimetype}`));
    },
  });
}

export const documentUpload = uploader(ALLOWED_DOCUMENT_TYPES, 20 * MB, 5);
export const imageUpload = uploader(ALLOWED_IMAGE_TYPES, 10 * MB, 10);
