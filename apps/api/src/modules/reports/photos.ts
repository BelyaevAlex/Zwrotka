import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { PhotoUpload } from "@bottlemap/contracts";
import { HOUR } from "@bottlemap/domain";
import sharp from "sharp";
import type { Config } from "../../config";
import type { ReportsRepo } from "./repo";
import { uploadPrefix } from "./submit";

export type PhotoContentType = "image/jpeg" | "image/png" | "image/heic";

export const PHOTO = {
  uploadUrlTtlS: 600,
  maxBytes: 10 * 1024 * 1024,
  maxEdgePx: 2048,
  minEdgePx: 64,
  /** A pending photo whose upload never arrived is rejected after this time. */
  missingUploadTimeoutMs: HOUR,
} as const;

const EXT: Record<PhotoContentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
};

/** Object storage used for report photos (S3-compatible, design D13). */
export interface PhotoStorage {
  presignPut(key: string, contentType: string, expiresInS: number): Promise<string>;
  /** Returns null when the object does not exist. */
  get(key: string): Promise<Buffer | null>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export function s3PhotoStorage(config: Config, client?: S3Client): PhotoStorage {
  const s3 =
    client ??
    new S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: Boolean(config.S3_ENDPOINT),
      credentials:
        config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
  const Bucket = config.S3_BUCKET;
  return {
    presignPut: (Key, ContentType, expiresIn) =>
      getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, ContentType }), { expiresIn }),
    async get(Key) {
      try {
        const res = await s3.send(new GetObjectCommand({ Bucket, Key }));
        return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
      } catch (err) {
        if (err instanceof NoSuchKey || (err as { name?: string }).name === "NoSuchKey") return null;
        throw err;
      }
    },
    async put(Key, Body, ContentType) {
      await s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async delete(Key) {
      await s3.send(new DeleteObjectCommand({ Bucket, Key }));
    },
  };
}

/** POST /v1/uploads/photo: a short-lived pre-signed PUT into the user's quarantine prefix. */
export async function createPhotoUpload(
  storage: PhotoStorage,
  userId: string,
  contentType: PhotoContentType,
  now: Date,
): Promise<PhotoUpload> {
  const photoKey = `${uploadPrefix(userId)}${randomUUID()}.${EXT[contentType]}`;
  const uploadUrl = await storage.presignPut(photoKey, contentType, PHOTO.uploadUrlTtlS);
  return {
    photoKey,
    uploadUrl,
    expiresAt: new Date(now.getTime() + PHOTO.uploadUrlTtlS * 1000).toISOString(),
  };
}

/**
 * Re-encodes an uploaded image as JPEG. sharp drops all metadata (EXIF incl. GPS, XMP, IPTC)
 * unless `withMetadata` is requested; `rotate()` first bakes the EXIF orientation into pixels.
 */
export async function stripExif(input: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(input, { failOn: "error" })
    .rotate()
    .resize({ width: PHOTO.maxEdgePx, height: PHOTO.maxEdgePx, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Moderation decision for a sanitised photo. Replaceable by a human queue or a classifier. */
export type Moderator = (photo: { data: Buffer; width: number; height: number }) => Promise<boolean>;

/** Default automatic check: a real, reasonably sized image. */
export const basicModerator: Moderator = async ({ width, height }) =>
  Math.min(width, height) >= PHOTO.minEdgePx;

/** Published (sanitised) location of a report photo. */
export const publishedPhotoKey = (reportId: string) => `photos/${reportId}.jpg`;

/**
 * Async moderation queue (task 8.2): strips EXIF from uploaded photos, publishes the clean copy,
 * deletes the original and moves `photo_status` from pending to approved / rejected.
 */
export async function moderatePendingPhotos(
  repo: ReportsRepo,
  storage: PhotoStorage,
  now: Date,
  moderator: Moderator = basicModerator,
  batch = 20,
): Promise<{ approved: number; rejected: number }> {
  const counts = { approved: 0, rejected: 0 };
  for (const photo of await repo.pendingPhotos(batch)) {
    const original = await storage.get(photo.photoKey);
    if (!original) {
      if (now.getTime() - photo.at.getTime() > PHOTO.missingUploadTimeoutMs) {
        await repo.setPhotoResult(photo.reportId, "rejected", null);
        counts.rejected++;
      }
      continue;
    }
    let clean: Awaited<ReturnType<typeof stripExif>> | null = null;
    if (original.length <= PHOTO.maxBytes) {
      try {
        clean = await stripExif(original);
      } catch {
        clean = null; // not a decodable image
      }
    }
    if (clean && (await moderator(clean))) {
      const key = publishedPhotoKey(photo.reportId);
      await storage.put(key, clean.data, "image/jpeg");
      await repo.setPhotoResult(photo.reportId, "approved", key);
      counts.approved++;
    } else {
      await repo.setPhotoResult(photo.reportId, "rejected", null);
      counts.rejected++;
    }
    await storage.delete(photo.photoKey);
  }
  return counts;
}
