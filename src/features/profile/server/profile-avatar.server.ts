import "server-only";

import { randomUUID } from "node:crypto";
import type { S3Client } from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import { db, user } from "@/db";
import {
  AVATAR_ALLOWED_MIMES,
  AVATAR_MAX_BYTES,
  AVATAR_MAX_BYTES_LABEL,
} from "@/features/profile/profile.schemas";
import { validateImageBytes } from "@/lib/storage/image-validation.server";
import { logger } from "@/lib/observability/logger.server";
import {
  buildUserObjectKey,
  createPresignedUploadUrl,
  deleteStorageObject,
  uploadStorageObject,
} from "@/lib/storage/s3-storage.server";

export const AVATAR_ROUTE_PREFIX = "/api/storage/avatar/";

/**
 * Extracts the managed S3 object key from a `/api/storage/avatar/<userId>/<file>` URL.
 */
export function extractManagedAvatarKey(
  imageUrl: string | null | undefined,
): string | null {
  if (!imageUrl || !imageUrl.startsWith(AVATAR_ROUTE_PREFIX)) {
    return null;
  }

  const remainder = imageUrl.slice(AVATAR_ROUTE_PREFIX.length);
  const segments = remainder.split("/").filter(Boolean);
  if (segments.length !== 2) {
    return null;
  }

  const [userId, fileName] = segments;
  try {
    return buildUserObjectKey(userId, "avatar", fileName);
  } catch {
    return null;
  }
}

export interface UploadUserAvatarParams {
  userId: string;
  bytes: Uint8Array;
  mimeType: string;
  previousImageUrl?: string | null;
  client?: S3Client;
}

/**
 * Validates avatar image bytes, uploads to user-scoped S3, updates `user.image`,
 * and removes any replaced managed avatar object best-effort.
 */
export async function uploadUserAvatar(
  params: UploadUserAvatarParams,
): Promise<{ imageUrl: string; storageKey: string }> {
  const validated = validateImageBytes(params.bytes, params.mimeType, {
    allowedMimes: AVATAR_ALLOWED_MIMES,
    maxBytes: AVATAR_MAX_BYTES,
    maxBytesLabel: AVATAR_MAX_BYTES_LABEL,
  });

  const fileName = `${randomUUID()}.${validated.extension}`;
  const storageKey = buildUserObjectKey(params.userId, "avatar", fileName);

  await uploadStorageObject(
    {
      key: storageKey,
      body: validated.bytes,
      contentType: validated.mimeType,
    },
    params.client,
  );

  const imageUrl = `${AVATAR_ROUTE_PREFIX}${params.userId}/${fileName}`;
  await db
    .update(user)
    .set({ image: imageUrl })
    .where(eq(user.id, params.userId));

  const previousKey = extractManagedAvatarKey(params.previousImageUrl);
  if (previousKey && previousKey !== storageKey) {
    await deleteStorageObject(previousKey, params.client).catch((error) => {
      logger.warn(
        {
          err: error,
          userId: params.userId,
          previousKey,
          storageKey,
        },
        "Failed to delete replaced avatar object from storage",
      );
    });
  }

  return { imageUrl, storageKey };
}

export interface CreateUserPresignedUploadParams {
  userId: string;
  folder: string;
  fileName: string;
  contentType: string;
  expiresInSeconds?: number;
  client?: S3Client;
}

/**
 * Creates a short-lived presigned PUT URL scoped under `users/<userId>/...`.
 */
export async function createUserPresignedUpload(
  params: CreateUserPresignedUploadParams,
): Promise<{ key: string; uploadUrl: string }> {
  const key = buildUserObjectKey(params.userId, params.folder, params.fileName);
  const uploadUrl = await createPresignedUploadUrl(
    {
      key,
      contentType: params.contentType,
      expiresInSeconds: params.expiresInSeconds,
    },
    params.client,
  );

  return { key, uploadUrl };
}
