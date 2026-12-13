import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as S3StorageModule from "@/lib/storage/s3-storage.server";

vi.mock("server-only", () => ({}));

const mockIsStorageConfigured = vi.fn();
const mockStreamStorageObjectResponse = vi.fn();

vi.mock("@/lib/storage/s3-storage.server", async () => {
  const actual = await vi.importActual<typeof S3StorageModule>(
    "@/lib/storage/s3-storage.server",
  );
  return {
    ...actual,
    isStorageConfigured: () => mockIsStorageConfigured(),
  };
});

vi.mock("@/lib/storage/s3-http.server", () => ({
  streamStorageObjectResponse: (...args: unknown[]) =>
    mockStreamStorageObjectResponse(...args),
}));

import { logger } from "@/lib/observability/logger.server";
import { GET } from "./route";

describe("GET /api/storage/avatar/[...key]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsStorageConfigured.mockReturnValue(true);
  });

  it("returns 404 for paths outside users/<id>/avatar/<file>", async () => {
    const tooFew = await GET(
      new Request("http://localhost/api/storage/avatar/a"),
      {
        params: Promise.resolve({ key: ["a"] }),
      },
    );
    expect(tooFew.status).toBe(404);

    const tooMany = await GET(
      new Request("http://localhost/api/storage/avatar/usr_1/extra/a.png"),
      {
        params: Promise.resolve({ key: ["usr_1", "extra", "a.png"] }),
      },
    );
    expect(tooMany.status).toBe(404);

    const traversal = await GET(
      new Request("http://localhost/api/storage/avatar/usr_1/..%2Fsecret.png"),
      {
        params: Promise.resolve({ key: ["usr_1", "../secret.png"] }),
      },
    );
    expect(traversal.status).toBe(404);
    expect(mockStreamStorageObjectResponse).not.toHaveBeenCalled();
  });

  it("returns 404 when the object is missing in S3", async () => {
    mockStreamStorageObjectResponse.mockResolvedValueOnce(null);

    const response = await GET(
      new Request("http://localhost/api/storage/avatar/usr_1/missing.png"),
      {
        params: Promise.resolve({ key: ["usr_1", "missing.png"] }),
      },
    );

    expect(response.status).toBe(404);
    expect(mockStreamStorageObjectResponse).toHaveBeenCalledWith({
      storageKey: "users/usr_1/avatar/missing.png",
      cacheControl: "public, max-age=31536000, immutable",
    });
  });

  it("streams stored avatar bytes with Content-Type and Cache-Control headers", async () => {
    mockStreamStorageObjectResponse.mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      }),
    );

    const response = await GET(
      new Request("http://localhost/api/storage/avatar/usr_1/avatar.png"),
      {
        params: Promise.resolve({ key: ["usr_1", "avatar.png"] }),
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=31536000, immutable",
    );
  });

  it("propagates incoming x-request-id and reports unhandled errors via withObservability", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    mockStreamStorageObjectResponse.mockResolvedValueOnce(
      new Response(new Uint8Array([1]), { status: 200 }),
    );

    const okResponse = await GET(
      new Request("http://localhost/api/storage/avatar/usr_1/avatar.png", {
        headers: { "x-request-id": "req-avatar-1" },
      }),
      {
        params: Promise.resolve({ key: ["usr_1", "avatar.png"] }),
      },
    );
    expect(okResponse.headers.get("x-request-id")).toBe("req-avatar-1");

    mockStreamStorageObjectResponse.mockRejectedValueOnce(
      new Error("Stream boom"),
    );

    await expect(
      GET(
        new Request("http://localhost/api/storage/avatar/usr_1/avatar.png", {
          headers: { "x-request-id": "req-avatar-err" },
        }),
        {
          params: Promise.resolve({ key: ["usr_1", "avatar.png"] }),
        },
      ),
    ).rejects.toThrow("Stream boom");

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "storage",
        route: "/api/storage/avatar/[...key]",
        requestId: "req-avatar-err",
      }),
      "Server error captured",
    );
    errorSpy.mockRestore();
  });
});
