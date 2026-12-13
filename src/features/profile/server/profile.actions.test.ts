import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as DbModule from "@/db";
import type * as S3StorageModule from "@/lib/storage/s3-storage.server";

vi.mock("server-only", () => ({}));

const mockRevalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

const mockGetCurrentSession = vi.fn();
vi.mock("@/lib/auth/session.server", () => ({
  getCurrentSession: () => mockGetCurrentSession(),
}));

const mockIsStorageConfigured = vi.fn();
const mockUploadStorageObject = vi.fn();
const mockDeleteStorageObject = vi.fn();
const mockCreatePresignedUploadUrl = vi.fn();

vi.mock("@/lib/storage/s3-storage.server", async () => {
  const actual = await vi.importActual<typeof S3StorageModule>(
    "@/lib/storage/s3-storage.server",
  );
  return {
    ...actual,
    isStorageConfigured: () => mockIsStorageConfigured(),
    uploadStorageObject: (...args: unknown[]) =>
      mockUploadStorageObject(...args),
    deleteStorageObject: (...args: unknown[]) =>
      mockDeleteStorageObject(...args),
    createPresignedUploadUrl: (...args: unknown[]) =>
      mockCreatePresignedUploadUrl(...args),
  };
});

const mockDbWhere = vi.fn();
const mockDbSet = vi.fn(() => ({ where: mockDbWhere }));
const mockDbUpdate = vi.fn(() => ({ set: mockDbSet }));

vi.mock("@/db", async () => {
  const actual = await vi.importActual<typeof DbModule>("@/db");
  return {
    ...actual,
    db: {
      update: () => mockDbUpdate(),
    },
  };
});

import {
  getCorrelationContext,
  type CorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import {
  createPresignedUploadAction,
  uploadAvatarAction,
} from "./profile.actions";

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

describe("profile.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsStorageConfigured.mockReturnValue(true);
    mockUploadStorageObject.mockResolvedValue("users/usr_1/avatar/mock.png");
    mockDeleteStorageObject.mockResolvedValue(undefined);
    mockCreatePresignedUploadUrl.mockResolvedValue(
      "https://signed.example.com/upload",
    );
    mockDbWhere.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated uploadAvatarAction calls", async () => {
    mockGetCurrentSession.mockResolvedValueOnce(null);

    const formData = new FormData();
    formData.set(
      "file",
      new File([VALID_PNG_BYTES], "avatar.png", { type: "image/png" }),
    );

    await expect(uploadAvatarAction(formData)).resolves.toEqual({
      ok: false,
      errorCode: "UNAUTHORIZED",
    });
    expect(mockUploadStorageObject).not.toHaveBeenCalled();
    expect(mockDbUpdate).not.toHaveBeenCalled();
  });

  it("rejects invalid image files before touching S3 or database", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", name: "Ada", email: "ada@example.com", image: null },
    });

    const formData = new FormData();
    formData.set(
      "file",
      new File([new Uint8Array([1, 2, 3, 4])], "fake.png", {
        type: "image/png",
      }),
    );

    await expect(uploadAvatarAction(formData)).resolves.toEqual({
      ok: false,
      errorCode: "INVALID_SIGNATURE",
    });
    expect(mockUploadStorageObject).not.toHaveBeenCalled();
    expect(mockDbUpdate).not.toHaveBeenCalled();
  });

  it("uploads valid avatar, updates user.image, and deletes previous managed avatar", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: {
        id: "usr_1",
        name: "Ada",
        email: "ada@example.com",
        image: "/api/storage/avatar/usr_1/old-avatar.png",
      },
    });

    const formData = new FormData();
    formData.set(
      "file",
      new File([VALID_PNG_BYTES], "avatar.png", { type: "image/png" }),
    );

    const result = await uploadAvatarAction(formData);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.imageUrl).toMatch(
        /^\/api\/storage\/avatar\/usr_1\/[0-9a-f-]+\.png$/,
      );
    }

    expect(mockUploadStorageObject).toHaveBeenCalledTimes(1);
    expect(mockDbUpdate).toHaveBeenCalledTimes(1);
    expect(mockDeleteStorageObject).toHaveBeenCalledWith(
      "users/usr_1/avatar/old-avatar.png",
      undefined,
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/[locale]/profile",
      "page",
    );
  });

  it("creates user-scoped presigned upload URLs for authenticated callers", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", name: "Ada", email: "ada@example.com", image: null },
    });
    let observedContext: CorrelationContext | undefined;
    mockCreatePresignedUploadUrl.mockImplementationOnce(async () => {
      observedContext = getCorrelationContext();
      return "https://signed.example.com/upload";
    });

    const result = await createPresignedUploadAction({
      folder: "exports",
      fileName: "notes.pdf",
      contentType: "application/pdf",
    });

    expect(observedContext?.requestId).toBeTruthy();
    expect(observedContext).toMatchObject({
      userId: "usr_1",
      source: "profile-action",
    });
    expect(result).toEqual({
      ok: true,
      key: "users/usr_1/exports/notes.pdf",
      uploadUrl: "https://signed.example.com/upload",
    });
  });

  it("logs warning when best-effort previous avatar deletion fails and still returns ok", async () => {
    const warnSpy = vi.spyOn(logger, "warn");
    mockGetCurrentSession.mockResolvedValueOnce({
      user: {
        id: "usr_1",
        name: "Ada",
        email: "ada@example.com",
        image: "/api/storage/avatar/usr_1/old-avatar.png",
      },
    });
    const deleteError = new Error("S3 delete failed");
    mockDeleteStorageObject.mockRejectedValueOnce(deleteError);

    const formData = new FormData();
    formData.set(
      "file",
      new File([VALID_PNG_BYTES], "avatar.png", { type: "image/png" }),
    );

    const result = await uploadAvatarAction(formData);
    expect(result.ok).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: deleteError,
        userId: "usr_1",
        previousKey: "users/usr_1/avatar/old-avatar.png",
      }),
      expect.any(String),
    );
    warnSpy.mockRestore();
  });

  it("logs unexpected non-ImageValidationError failures in uploadAvatarAction and createPresignedUploadAction", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", name: "Ada", email: "ada@example.com", image: null },
    });
    const uploadBoom = new Error("S3 upload unreachable");
    mockUploadStorageObject.mockRejectedValueOnce(uploadBoom);

    const formData = new FormData();
    formData.set(
      "file",
      new File([VALID_PNG_BYTES], "avatar.png", { type: "image/png" }),
    );

    await expect(uploadAvatarAction(formData)).resolves.toEqual({
      ok: false,
      errorCode: "GENERIC",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: uploadBoom,
        userId: "usr_1",
        tags: expect.objectContaining({ action: "uploadAvatarAction" }),
      }),
      "Server error captured",
    );

    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", name: "Ada", email: "ada@example.com", image: null },
    });
    const presignBoom = new Error("Presign error");
    mockCreatePresignedUploadUrl.mockRejectedValueOnce(presignBoom);

    await expect(
      createPresignedUploadAction({
        folder: "exports",
        fileName: "notes.pdf",
        contentType: "application/pdf",
      }),
    ).resolves.toEqual({
      ok: false,
      errorCode: "GENERIC",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: presignBoom,
        userId: "usr_1",
        tags: expect.objectContaining({
          action: "createPresignedUploadAction",
        }),
      }),
      "Server error captured",
    );
    errorSpy.mockRestore();
  });
});
