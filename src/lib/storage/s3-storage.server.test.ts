import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { trace, type Span, type Tracer } from "@opentelemetry/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetSignedUrl = vi.fn(
  async (_client: unknown, command: { input: { Key?: string } }) =>
    `https://signed.example.com/${command.input.Key ?? ""}`,
);

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: (...args: unknown[]) =>
    mockGetSignedUrl(args[0], args[1] as { input: { Key?: string } }),
}));

import { logger } from "@/lib/observability/logger.server";
import { loadStorageObjectSafe } from "./s3-http.server";
import {
  buildUserObjectKey,
  checkStorageHealth,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  deleteStorageObject,
  isStorageConfigured,
  readStorageObject,
  readStorageObjectWithMeta,
  uploadStorageObject,
} from "./s3-storage.server";

const originalEnv = { ...process.env };

function setConfiguredS3Env() {
  process.env.S3_ENDPOINT = "http://localhost:9010";
  process.env.S3_REGION = "us-east-1";
  process.env.S3_BUCKET = "next-boilerplate";
  process.env.S3_ACCESS_KEY_ID = "s3admin";
  process.env.S3_SECRET_ACCESS_KEY = "s3admin123";
  process.env.S3_FORCE_PATH_STYLE = "true";
}

describe("s3-storage.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setConfiguredS3Env();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe("buildUserObjectKey", () => {
    it("builds sanitized user-scoped keys", () => {
      expect(buildUserObjectKey("usr_123", "avatar", "photo 1.png")).toBe(
        "users/usr_123/avatar/photo-1.png",
      );
      expect(
        buildUserObjectKey("usr_123", "/exports/2026/", "report.pdf"),
      ).toBe("users/usr_123/exports/2026/report.pdf");
    });

    it("blocks path traversal in userId, folder, and fileName", () => {
      expect(() => buildUserObjectKey("../admin", "avatar", "a.png")).toThrow();
      expect(() =>
        buildUserObjectKey("usr_123", "../secrets", "a.png"),
      ).toThrow();
      expect(() =>
        buildUserObjectKey("usr_123", "avatar", "../secret.png"),
      ).toThrow();
      expect(() =>
        buildUserObjectKey("usr_123", "avatar", "sub/file.png"),
      ).toThrow();
    });
  });

  describe("isStorageConfigured & checkStorageHealth", () => {
    it("skips gracefully when S3 env vars are missing", async () => {
      delete process.env.S3_BUCKET;
      delete process.env.S3_ACCESS_KEY_ID;
      delete process.env.S3_SECRET_ACCESS_KEY;

      expect(isStorageConfigured()).toBe(false);
      await expect(checkStorageHealth()).resolves.toEqual({
        configured: false,
        ok: false,
      });
    });

    it("checks bucket health when configured", async () => {
      const mockSend = vi.fn().mockResolvedValueOnce({});
      const fakeClient = { send: mockSend } as unknown as S3Client;

      await expect(checkStorageHealth(fakeClient)).resolves.toEqual({
        configured: true,
        ok: true,
      });
      expect(mockSend).toHaveBeenCalledWith(expect.any(HeadBucketCommand));
    });

    it("returns ok: false and logs structured warning without credentials when HeadBucketCommand fails", async () => {
      const warnSpy = vi.spyOn(logger, "warn");
      const mockSend = vi.fn().mockRejectedValueOnce(new Error("unreachable"));
      const fakeClient = { send: mockSend } as unknown as S3Client;

      await expect(checkStorageHealth(fakeClient)).resolves.toEqual({
        configured: true,
        ok: false,
      });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          bucket: "next-boilerplate",
          err: expect.any(Error),
        }),
        expect.any(String),
      );
      const serialized = JSON.stringify(warnSpy.mock.calls[0]);
      expect(serialized).not.toContain("s3admin");
      warnSpy.mockRestore();
    });
  });

  describe("object operations with mocked S3Client", () => {
    it("uploads, reads, deletes, and creates presigned URLs", async () => {
      const payload = new Uint8Array([1, 2, 3, 4]);
      const mockSend = vi.fn(async (command: unknown) => {
        if (command instanceof GetObjectCommand) {
          return {
            ContentType: "image/png",
            Body: {
              transformToByteArray: async () => payload,
            },
          };
        }
        return {};
      });
      const fakeClient = { send: mockSend } as unknown as S3Client;

      const key = "users/usr_1/avatar/test.png";
      await expect(
        uploadStorageObject(
          { key, body: payload, contentType: "image/png" },
          fakeClient,
        ),
      ).resolves.toBe(key);
      expect(mockSend).toHaveBeenCalledWith(expect.any(PutObjectCommand));

      await expect(readStorageObject(key, fakeClient)).resolves.toEqual(
        payload,
      );
      expect(mockSend).toHaveBeenCalledWith(expect.any(GetObjectCommand));

      await expect(
        deleteStorageObject(key, fakeClient),
      ).resolves.toBeUndefined();
      expect(mockSend).toHaveBeenCalledWith(expect.any(DeleteObjectCommand));

      await expect(
        createPresignedUploadUrl(
          { key, contentType: "image/png", expiresInSeconds: 120 },
          fakeClient,
        ),
      ).resolves.toBe(`https://signed.example.com/${key}`);

      await expect(
        createPresignedDownloadUrl({ key, expiresInSeconds: 120 }, fakeClient),
      ).resolves.toBe(`https://signed.example.com/${key}`);
    });

    it("emits storage.s3.<op> spans with bucket attribute for S3 operations", async () => {
      const fakeSpan = {
        setAttribute: vi.fn(),
        setAttributes: vi.fn(),
        addEvent: vi.fn(),
        setStatus: vi.fn(),
        updateName: vi.fn(),
        end: vi.fn(),
        isRecording: vi.fn(() => true),
        recordException: vi.fn(),
      } as unknown as Span;
      const startActiveSpan = vi.fn(
        async (
          _name: string,
          _options: unknown,
          cb: (span: Span) => Promise<unknown>,
        ) => cb(fakeSpan),
      );
      const tracerSpy = vi
        .spyOn(trace, "getTracer")
        .mockReturnValue({ startActiveSpan } as unknown as Tracer);

      const payload = new Uint8Array([9, 8]);
      const mockSend = vi.fn(async (command: unknown) => {
        if (command instanceof GetObjectCommand) {
          return {
            ContentType: "image/png",
            Body: { transformToByteArray: async () => payload },
          };
        }
        return {};
      });
      const fakeClient = { send: mockSend } as unknown as S3Client;

      try {
        await checkStorageHealth(fakeClient);
        await uploadStorageObject(
          {
            key: "users/u1/avatar/a.png",
            body: payload,
            contentType: "image/png",
          },
          fakeClient,
        );
        await readStorageObjectWithMeta("users/u1/avatar/a.png", fakeClient);
        await deleteStorageObject("users/u1/avatar/a.png", fakeClient);

        expect(startActiveSpan).toHaveBeenCalledWith(
          "storage.s3.health",
          {
            attributes: expect.objectContaining({ bucket: "next-boilerplate" }),
          },
          expect.any(Function),
        );
        expect(startActiveSpan).toHaveBeenCalledWith(
          "storage.s3.upload",
          {
            attributes: expect.objectContaining({ bucket: "next-boilerplate" }),
          },
          expect.any(Function),
        );
        expect(startActiveSpan).toHaveBeenCalledWith(
          "storage.s3.read",
          {
            attributes: expect.objectContaining({ bucket: "next-boilerplate" }),
          },
          expect.any(Function),
        );
        expect(startActiveSpan).toHaveBeenCalledWith(
          "storage.s3.delete",
          {
            attributes: expect.objectContaining({ bucket: "next-boilerplate" }),
          },
          expect.any(Function),
        );
      } finally {
        tracerSpy.mockRestore();
      }
    });

    it("logs structured errors on upload/delete/unexpected-read failures without credentials", async () => {
      const errorSpy = vi.spyOn(logger, "error");
      const warnSpy = vi.spyOn(logger, "warn");
      const mockSend = vi
        .fn()
        .mockRejectedValueOnce(new Error("put failed"))
        .mockRejectedValueOnce(new Error("delete failed"));
      const fakeClient = { send: mockSend } as unknown as S3Client;

      await expect(
        uploadStorageObject(
          {
            key: "users/u1/avatar/a.png",
            body: new Uint8Array([1]),
            contentType: "image/png",
          },
          fakeClient,
        ),
      ).rejects.toThrow("put failed");

      await expect(
        deleteStorageObject("users/u1/avatar/a.png", fakeClient),
      ).rejects.toThrow("delete failed");

      expect(errorSpy).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("s3admin");

      const notFoundErr = Object.assign(new Error("NoSuchKey"), {
        name: "NoSuchKey",
      });
      const safeClient = {
        send: vi
          .fn()
          .mockRejectedValueOnce(notFoundErr)
          .mockRejectedValueOnce(new Error("S3 unexpected read failure")),
      } as unknown as S3Client;

      await expect(
        loadStorageObjectSafe("users/u1/avatar/missing.png", safeClient),
      ).resolves.toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(2);

      await expect(
        loadStorageObjectSafe("users/u1/avatar/broken.png", safeClient),
      ).resolves.toBeNull();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          key: "users/u1/avatar/broken.png",
          err: expect.any(Error),
        }),
        expect.any(String),
      );
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("s3admin");

      errorSpy.mockRestore();
      warnSpy.mockRestore();
    });
  });
});
