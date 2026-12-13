import "server-only";

import type { S3Client } from "@aws-sdk/client-s3";
import { logger } from "@/lib/observability/logger.server";
import {
  isS3NotFoundError,
  readStorageObjectWithMeta,
  type StoredObjectResult,
} from "./s3-storage.server";

/**
 * Loads an S3 object safely, returning null when the key is missing or unreadable.
 */
export async function loadStorageObjectSafe(
  key: string,
  overrideClient?: S3Client,
): Promise<StoredObjectResult | null> {
  try {
    return await readStorageObjectWithMeta(key, overrideClient);
  } catch (error) {
    if (isS3NotFoundError(error)) {
      logger.debug({ err: error, key }, "Storage object not found");
    } else {
      logger.warn(
        { err: error, key },
        "Unexpected error loading storage object",
      );
    }
    return null;
  }
}

/**
 * Streams an S3 object in an HTTP response with Content-Type and Cache-Control headers.
 * Returns null when the object does not exist or cannot be read.
 */
export async function streamStorageObjectResponse(params: {
  storageKey: string;
  fallbackContentType?: string;
  cacheControl: string;
  client?: S3Client;
}): Promise<Response | null> {
  const loaded = await loadStorageObjectSafe(params.storageKey, params.client);
  if (!loaded) {
    return null;
  }

  return new Response(Buffer.from(loaded.bytes), {
    status: 200,
    headers: {
      "Content-Type":
        loaded.contentType ||
        params.fallbackContentType ||
        "application/octet-stream",
      "Cache-Control": params.cacheControl,
    },
  });
}
