"use server";

import { revalidatePath } from "next/cache";
import {
  presignedUploadSchema,
  type PresignedUploadActionInput,
} from "@/features/profile/profile.schemas";
import {
  createUserPresignedUpload,
  uploadUserAvatar,
} from "@/features/profile/server/profile-avatar.server";
import { runServerActionWithCorrelation } from "@/lib/observability/context.server";
import { reportServerError } from "@/lib/observability/error-reporter.server";
import { getCurrentSession } from "@/lib/auth/session.server";
import {
  ImageValidationError,
  type ImageValidationErrorCode,
} from "@/lib/storage/image-validation.server";
import { isStorageConfigured } from "@/lib/storage/s3-storage.server";

export type UploadAvatarErrorCode =
  | "UNAUTHORIZED"
  | "FILE_REQUIRED"
  | "STORAGE_UNAVAILABLE"
  | "GENERIC"
  | ImageValidationErrorCode;

export type UploadAvatarResult =
  | { ok: true; imageUrl: string }
  | { ok: false; errorCode: UploadAvatarErrorCode };

export type PresignedUploadResult =
  | { ok: true; key: string; uploadUrl: string }
  | {
      ok: false;
      errorCode:
        "UNAUTHORIZED" | "INVALID_INPUT" | "STORAGE_UNAVAILABLE" | "GENERIC";
    };

/**
 * Validates and uploads a FormData `file` as the authenticated user's profile avatar.
 */
export async function uploadAvatarAction(
  formData: FormData,
): Promise<UploadAvatarResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, errorCode: "UNAUTHORIZED" };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, errorCode: "FILE_REQUIRED" };
  }

  if (!isStorageConfigured()) {
    return { ok: false, errorCode: "STORAGE_UNAVAILABLE" };
  }

  return runServerActionWithCorrelation(
    session.user.id,
    "profile-action",
    async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const result = await uploadUserAvatar({
          userId: session.user.id,
          bytes,
          mimeType: file.type,
          previousImageUrl: session.user.image,
        });

        revalidatePath("/[locale]/profile", "page");
        revalidatePath("/[locale]/dashboard", "page");

        return { ok: true, imageUrl: result.imageUrl };
      } catch (error) {
        if (error instanceof ImageValidationError) {
          return { ok: false, errorCode: error.code };
        }
        await reportServerError(error, {
          source: "profile-action",
          userId: session.user.id,
          tags: { action: "uploadAvatarAction" },
        });
        return { ok: false, errorCode: "GENERIC" };
      }
    },
  );
}

/**
 * Issues a user-scoped presigned S3 upload URL for direct client uploads.
 */
export async function createPresignedUploadAction(
  input: PresignedUploadActionInput,
): Promise<PresignedUploadResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, errorCode: "UNAUTHORIZED" };
  }

  const parsed = presignedUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errorCode: "INVALID_INPUT" };
  }

  if (!isStorageConfigured()) {
    return { ok: false, errorCode: "STORAGE_UNAVAILABLE" };
  }

  return runServerActionWithCorrelation(
    session.user.id,
    "profile-action",
    async () => {
      try {
        const result = await createUserPresignedUpload({
          userId: session.user.id,
          ...parsed.data,
        });
        return { ok: true, ...result };
      } catch (error) {
        await reportServerError(error, {
          source: "profile-action",
          userId: session.user.id,
          tags: {
            action: "createPresignedUploadAction",
            folder: parsed.data.folder,
          },
          extra: {
            folder: parsed.data.folder,
          },
        });
        return { ok: false, errorCode: "GENERIC" };
      }
    },
  );
}
