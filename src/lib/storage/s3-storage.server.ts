import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { logger } from "@/lib/observability/logger.server";
import { withSpan } from "@/lib/observability/tracer.server";

export interface StoredObjectInput {
  key: string;
  body: Uint8Array;
  contentType: string;
}

export interface StoredObjectResult {
  bytes: Uint8Array;
  contentType?: string;
}

export interface PresignedUploadInput {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}

export interface PresignedDownloadInput {
  key: string;
  expiresInSeconds?: number;
}

export interface StorageHealthResult {
  configured: boolean;
  ok: boolean;
}

interface StorageConfig {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

let cachedClient: { cacheKey: string; client: S3Client } | null = null;

function readStorageConfig(): StorageConfig {
  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
  const region = process.env.S3_REGION?.trim() || "us-east-1";
  const bucket = process.env.S3_BUCKET?.trim() || "";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || "";
  const forcePathStyleEnv = process.env.S3_FORCE_PATH_STYLE?.trim();
  const forcePathStyle =
    forcePathStyleEnv !== undefined && forcePathStyleEnv.length > 0
      ? forcePathStyleEnv === "true"
      : Boolean(endpoint);

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
  };
}

/**
 * Returns true when the required S3-compatible storage environment variables are set.
 */
export function isStorageConfigured(): boolean {
  const config = readStorageConfig();
  return Boolean(config.bucket && config.accessKeyId && config.secretAccessKey);
}

function getRequiredStorageConfig(): StorageConfig {
  const config = readStorageConfig();
  if (!config.bucket || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error(
      "S3 storage is not configured. Set S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.",
    );
  }
  return config;
}

function getS3Client(
  config: StorageConfig,
  overrideClient?: S3Client,
): S3Client {
  if (overrideClient) {
    return overrideClient;
  }

  const cacheKey = `${config.endpoint ?? ""}|${config.region}|${config.accessKeyId}|${config.forcePathStyle}`;
  if (cachedClient && cachedClient.cacheKey === cacheKey) {
    return cachedClient.client;
  }

  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  cachedClient = { cacheKey, client };
  return client;
}

function sanitizeSegment(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9._-]/g, "-");
}

/**
 * Builds a user-scoped S3 object key (`users/<userId>/<folder>/<fileName>`), blocking path traversal.
 */
export function buildUserObjectKey(
  userId: string,
  folder: string,
  fileName: string,
): string {
  if (
    !userId.trim() ||
    userId.includes("/") ||
    userId.includes("\\") ||
    userId.includes("..")
  ) {
    throw new Error("Invalid userId for storage object key.");
  }

  const safeUserId = sanitizeSegment(userId);
  if (!safeUserId || safeUserId === "." || safeUserId === "..") {
    throw new Error("Invalid userId for storage object key.");
  }

  const rawFolderSegments = folder.split(/[/\\]+/).filter(Boolean);
  if (
    rawFolderSegments.length === 0 ||
    rawFolderSegments.some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Invalid folder for storage object key.");
  }
  const safeFolder = rawFolderSegments.map(sanitizeSegment).join("/");

  const trimmedFile = fileName.trim();
  if (
    !trimmedFile ||
    trimmedFile.includes("/") ||
    trimmedFile.includes("\\") ||
    trimmedFile === "." ||
    trimmedFile === ".." ||
    trimmedFile.includes("..")
  ) {
    throw new Error("Invalid fileName for storage object key.");
  }

  const safeFileName = sanitizeSegment(trimmedFile);
  if (!safeFileName || safeFileName === "." || safeFileName === "..") {
    throw new Error("Invalid fileName for storage object key.");
  }

  return `users/${safeUserId}/${safeFolder}/${safeFileName}`;
}

/**
 * Returns true when an S3 SDK error represents a missing object (NoSuchKey / NotFound / HTTP 404).
 */
export function isS3NotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    err.name === "NoSuchKey" ||
    err.name === "NotFound" ||
    err.Code === "NoSuchKey" ||
    err.Code === "NotFound" ||
    err.$metadata?.httpStatusCode === 404
  );
}

/**
 * Checks whether the configured S3 bucket is reachable; skips gracefully when unconfigured.
 */
export async function checkStorageHealth(
  overrideClient?: S3Client,
): Promise<StorageHealthResult> {
  if (!isStorageConfigured()) {
    return { configured: false, ok: false };
  }

  const config = getRequiredStorageConfig();
  const client = getS3Client(config, overrideClient);

  return withSpan(
    "storage.s3.health",
    { bucket: config.bucket },
    async (span) => {
      try {
        await client.send(
          new HeadBucketCommand({
            Bucket: config.bucket,
          }),
        );
        span.setAttribute("storage.ok", true);
        return { configured: true, ok: true };
      } catch (error) {
        span.setAttribute("storage.ok", false);
        logger.warn(
          { err: error, bucket: config.bucket },
          "S3 storage health check failed",
        );
        return { configured: true, ok: false };
      }
    },
  );
}

/**
 * Uploads binary object bytes to S3-compatible storage and returns the stored key.
 */
export async function uploadStorageObject(
  input: StoredObjectInput,
  overrideClient?: S3Client,
): Promise<string> {
  const config = getRequiredStorageConfig();
  const client = getS3Client(config, overrideClient);

  return withSpan(
    "storage.s3.upload",
    { bucket: config.bucket, key: input.key },
    async () => {
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: input.key,
            Body: input.body,
            ContentType: input.contentType,
          }),
        );
        return input.key;
      } catch (error) {
        logger.error(
          {
            err: error,
            bucket: config.bucket,
            key: input.key,
            contentType: input.contentType,
          },
          "Failed to upload S3 storage object",
        );
        throw error;
      }
    },
  );
}

/**
 * Reads an object and its Content-Type metadata from S3-compatible storage.
 */
export async function readStorageObjectWithMeta(
  key: string,
  overrideClient?: S3Client,
): Promise<StoredObjectResult> {
  const config = getRequiredStorageConfig();
  const client = getS3Client(config, overrideClient);

  return withSpan(
    "storage.s3.read",
    { bucket: config.bucket, key },
    async () => {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: key,
          }),
        );

        if (!response.Body) {
          throw new Error(`Storage object body missing for key: ${key}`);
        }

        const bytes = await response.Body.transformToByteArray();
        return {
          bytes,
          contentType: response.ContentType,
        };
      } catch (error) {
        if (isS3NotFoundError(error)) {
          logger.debug(
            { err: error, bucket: config.bucket, key },
            "S3 storage object not found",
          );
        } else {
          logger.error(
            { err: error, bucket: config.bucket, key },
            "Failed to read S3 storage object",
          );
        }
        throw error;
      }
    },
  );
}

/**
 * Reads binary bytes of an object from S3-compatible storage.
 */
export async function readStorageObject(
  key: string,
  overrideClient?: S3Client,
): Promise<Uint8Array> {
  const result = await readStorageObjectWithMeta(key, overrideClient);
  return result.bytes;
}

/**
 * Deletes an object from S3-compatible storage.
 */
export async function deleteStorageObject(
  key: string,
  overrideClient?: S3Client,
): Promise<void> {
  const config = getRequiredStorageConfig();
  const client = getS3Client(config, overrideClient);

  return withSpan(
    "storage.s3.delete",
    { bucket: config.bucket, key },
    async () => {
      try {
        await client.send(
          new DeleteObjectCommand({
            Bucket: config.bucket,
            Key: key,
          }),
        );
      } catch (error) {
        logger.error(
          { err: error, bucket: config.bucket, key },
          "Failed to delete S3 storage object",
        );
        throw error;
      }
    },
  );
}

/**
 * Generates a short-lived presigned PUT URL for direct-to-S3 uploads.
 */
export async function createPresignedUploadUrl(
  input: PresignedUploadInput,
  overrideClient?: S3Client,
): Promise<string> {
  const config = getRequiredStorageConfig();
  const client = getS3Client(config, overrideClient);

  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: input.key,
      ContentType: input.contentType,
    }),
    { expiresIn: input.expiresInSeconds ?? 300 },
  );
}

/**
 * Generates a short-lived presigned GET URL for private S3 object downloads.
 */
export async function createPresignedDownloadUrl(
  input: PresignedDownloadInput,
  overrideClient?: S3Client,
): Promise<string> {
  const config = getRequiredStorageConfig();
  const client = getS3Client(config, overrideClient);

  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: input.key,
    }),
    { expiresIn: input.expiresInSeconds ?? 300 },
  );
}
