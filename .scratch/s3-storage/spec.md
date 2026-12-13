# Spec: S3-Compatible Object Storage & Avatar Upload

Status: ready-for-agent

## Problem Statement

Boilerplate SaaS applications routinely need binary file storage (user avatars, document exports, assets), plus a local S3 emulator that works offline without AWS credentials. Currently `Next-Boilerplate` has no S3 storage client, no local S3 container in `docker-compose.yml`, no binary validation helpers, and `/[locale]/profile` only accepts an external HTTP URL for user avatars.

## Solution

Adopt a clean, reusable S3-compatible storage module modeled after the proven pattern in `pestwase-dossie` (`@aws-sdk/client-s3` + `ghcr.io/versity/versitygw` in `docker-compose.yml`), extended with `@aws-sdk/s3-request-presigner` for direct presigned upload/download URLs and `DeleteObjectCommand` cleanup. Expose pure, generic server helpers (`src/lib/storage/`) with magic-byte validation, plus an end-to-end authenticated avatar upload/stream flow on `/[locale]/profile` as the boilerplate reference implementation.

## User Stories

1. As a developer cloning the boilerplate, I want `pnpm db:up` (`docker-compose.yml`) to spin up a local S3-compatible `versitygw` container alongside PostgreSQL with pre-created bucket and CORS enabled, so that S3 uploads and presigned URLs work out of the box locally.
2. As a developer building features on top of this boilerplate, I want generic server-only S3 helpers (`uploadStorageObject`, `readStorageObject`, `deleteStorageObject`, `createPresignedUploadUrl`, `createPresignedDownloadUrl`, `checkStorageHealth`, `buildUserObjectKey`, `validateImageBuffer`), so that I can store and serve any user-scoped file safely.
3. As an authenticated user on `/[locale]/profile`, I want to upload a PNG, JPEG, or WebP avatar image directly (in addition to or replacing an external URL) and have it validated and served securely, so that my profile avatar works without relying on third-party image hosts.

## Implementation Decisions

- **Local Development Emulator (`docker-compose.yml` & `.env.example`)**:
  - Add `s3` service using `ghcr.io/versity/versitygw:v1.8.0` (POSIX backend, API port `9000` mapped to `${S3_API_PORT:-9010}`, WebUI port `9001` mapped to `${S3_UI_PORT:-9011}`, `/health` check, `VGW_CORS_ALLOW_ORIGIN: "*"`, auto-creating `${S3_BUCKET:-next-boilerplate}`).
  - Add optional S3 env vars to `.env.example`: `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`.
  - Keep `docker-compose.test.yml` PostgreSQL-only (`tmpfs`) so Vitest/Playwright suites remain fast and conflict-free; test S3 boundaries via unit/integration mocks and HTTP boundary tests.
- **Generic Storage Infrastructure (`src/lib/storage/`)**:
  - `s3-storage.server.ts` (`import "server-only"`): lazy/configured `S3Client` (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`), `isStorageConfigured()`, `buildUserObjectKey(userId, folder, fileName)` (sanitizing path traversal and filenames under `users/${userId}/...`), `uploadStorageObject`, `readStorageObject`, `deleteStorageObject`, `createPresignedUploadUrl`, `createPresignedDownloadUrl`, and `checkStorageHealth` (`HeadBucketCommand`).
  - `image-validation.server.ts`: pure validation (`validateImageBuffer` / `validateImageBytes`) checking MIME allowlist (`image/png`, `image/jpeg`, `image/webp`), byte size limit (e.g. 2 MB for avatars), non-empty payload, and magic-byte header verification (PNG, JPEG, WebP signatures).
  - `s3-http.server.ts`: response streaming helper (`streamStorageObjectResponse` with `Content-Type`, `Cache-Control`, and safe `loadStorageObjectSafe`).
- **Healthcheck Integration (`GET /api/health`)**:
  - When S3 env vars are configured, optionally include `storage` status in `/api/health`; skip gracefully when S3 is unconfigured in minimal setups.
- **End-to-End Reference Flow: Profile Avatar Upload (Server Action + HTTP Streaming)**:
  - Add `"use server"` Server Actions in `src/features/profile/server/profile.actions.ts` (and configure `experimental.serverActions.bodySizeLimit: "4mb"` in `next.config.ts` to support `FormData` image uploads cleanly):
    - `uploadAvatarAction(formData)`: checks `requireAuthenticatedSession` / `getServerSession`, validates image bytes via `validateImageBuffer`, uploads to `users/<userId>/avatar/<uuid>.<ext>`, updates `user.image` to `/api/storage/avatar/<userId>/<file>`, deletes any previous managed avatar object best-effort, calls `revalidatePath`, and returns the updated URL.
    - `createPresignedUploadAction(input)`: optional reusable `"use server"` helper for direct-to-S3 large file uploads using `@aws-sdk/s3-request-presigner` scoped under `users/<userId>/...`.
  - Add `GET /api/storage/avatar/[...key]` (`route.ts`): serves stored avatar bytes via `streamStorageObjectResponse` with `Content-Type` and `Cache-Control` (restricted strictly to keys under `users/<id>/avatar/...` so it never acts as an arbitrary bucket proxy), returning `404` when missing.
  - Enhance `ProfileDetailsForm` (`src/features/profile/components/profile-details-form.tsx`) with a localized file picker / upload trigger calling `uploadAvatarAction` alongside the existing avatar preview, keeping `en` and `pt-BR` translations in sync.
  - Note: in `account-security`'s `beforeDelete` hook, optionally clean up managed user S3 avatar objects best-effort when deleting a `User`.

## Testing Decisions

- **Unit (`Vitest` `node`)**: Test `buildUserObjectKey` sanitization/path-traversal prevention and `validateImageBuffer` across valid PNG/JPEG/WebP buffers, spoofed MIME types (bad magic bytes), oversized payloads, and empty buffers.
- **Integration (`Vitest` `node`)**: Test `s3-storage.server.ts` operations (`uploadStorageObject`, `readStorageObject`, `deleteStorageObject`, `createPresignedUploadUrl`, `checkStorageHealth`), `uploadAvatarAction` (`401`/unauthenticated error, invalid image rejection, valid upload), and `GET /api/storage/avatar/[...key]` path guards (`404` outside `users/*/avatar/*`) with a mocked `S3Client`.
- **Client UI (`jsdom` + Testing Library)**: Test `ProfileDetailsForm` file selection error handling and upload state feedback.
- **End-to-End (`Playwright`)**: Verify avatar upload control renders accessibly and handles invalid/mocked responses cleanly on `/[locale]/profile`.

## Out of Scope

- Multi-file media library UI, video transcoding, or image resizing pipelines (Sharp).
- Bucket-wide public file browser or organization/tenant-scoped storage (`orgs/...`).
- Product-specific document ingestion or RAG storage rules.
