import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { env, repoRoot } from "../config/env";
import { notFound } from "../lib/errors";
import { randomToken } from "../lib/security";

/**
 * Object storage abstraction. File bytes live in the driver; PostgreSQL only
 * stores metadata + the opaque `storageKey`. Keys are always namespaced by
 * organization so a key can never collide across tenants.
 */
export interface StorageDriver {
  readonly name: "local" | "s3";
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ stream: Readable; size?: number }>;
  delete(key: string): Promise<void>;
}

class LocalDiskStorage implements StorageDriver {
  readonly name = "local" as const;
  private readonly root: string;

  constructor(dir: string) {
    // Relative paths resolve against the monorepo root.
    this.root = isAbsolute(dir) ? dir : resolve(repoRoot, dir);
  }

  private pathFor(key: string): string {
    const full = normalize(join(this.root, key));
    if (!full.startsWith(this.root + sep)) throw notFound("File");
    return full;
  }

  async put(key: string, body: Buffer) {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async get(key: string) {
    const path = this.pathFor(key);
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) throw notFound("File");
    return { stream: createReadStream(path), size: info.size };
  }

  async delete(key: string) {
    await rm(this.pathFor(key), { force: true });
  }
}

class S3Storage implements StorageDriver {
  readonly name = "s3" as const;
  private readonly client: S3Client;

  constructor(private readonly bucket: string) {
    this.client = new S3Client({
      region: env.S3_REGION ?? "us-east-1",
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: Boolean(env.S3_ENDPOINT), // MinIO / R2 style endpoints
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
  }

  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType, ServerSideEncryption: "AES256" }),
    );
  }

  async get(key: string) {
    try {
      const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!out.Body) throw notFound("File");
      return { stream: out.Body as Readable, size: out.ContentLength };
    } catch (err) {
      if ((err as { name?: string }).name === "NoSuchKey") throw notFound("File");
      throw err;
    }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

function createStorage(): StorageDriver {
  if (env.STORAGE_DRIVER === "s3") {
    if (!env.S3_BUCKET) throw new Error("STORAGE_DRIVER=s3 requires S3_BUCKET");
    return new S3Storage(env.S3_BUCKET);
  }
  return new LocalDiskStorage(env.STORAGE_LOCAL_DIR);
}

export const storage: StorageDriver = createStorage();

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "text/plain": "txt",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

export const ALLOWED_DOCUMENT_TYPES = Object.keys(EXTENSIONS);
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function buildStorageKey(organizationId: string, folder: string, mimeType: string): string {
  const ext = EXTENSIONS[mimeType] ?? "bin";
  const now = new Date();
  return `org/${organizationId}/${folder}/${now.getUTCFullYear()}/${randomToken(18)}.${ext}`;
}
