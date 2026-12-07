import { buildStorageKey, storage } from "../../integrations/storage";

export interface StoredFile {
  key: string;
  originalName: string;
  mimeType: string;
  size: number;
}

/**
 * Writes uploaded files to object storage *before* the database transaction
 * that records their metadata. If the transaction fails, call `discard`.
 */
export const documentFiles = {
  async store(organizationId: string, folder: string, files: Express.Multer.File[]): Promise<StoredFile[]> {
    const stored: StoredFile[] = [];
    try {
      for (const file of files) {
        const key = buildStorageKey(organizationId, folder, file.mimetype);
        await storage.put(key, file.buffer, file.mimetype);
        stored.push({
          key,
          originalName: file.originalname.replace(/[^\w.\- ()]/g, "_").slice(0, 200) || "document",
          mimeType: file.mimetype,
          size: file.size,
        });
      }
      return stored;
    } catch (err) {
      await this.discard(stored);
      throw err;
    }
  },

  async discard(files: StoredFile[]) {
    await Promise.all(files.map((f) => storage.delete(f.key).catch(() => undefined)));
  },
};
