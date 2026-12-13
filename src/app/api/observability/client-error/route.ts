import { trace } from "@opentelemetry/api";
import { NextResponse } from "next/server";
import { withObservability } from "@/lib/observability/api-route.server";
import {
  checkClientErrorRateLimit,
  extractClientIp,
} from "@/lib/observability/client-error-rate-limit.server";
import {
  CLIENT_ERROR_LIMITS,
  type ClientErrorReport,
  clientErrorReportSchema,
  sanitizeClientErrorText,
  sanitizeRoute,
} from "@/lib/observability/client-error.schemas";
import { updateCorrelationContext } from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import { getCurrentSession } from "@/lib/auth/session.server";

function sanitizeReportForServer(report: ClientErrorReport): ClientErrorReport {
  return {
    ...report,
    name: sanitizeClientErrorText(
      report.name,
      CLIENT_ERROR_LIMITS.maxNameLength,
    ),
    message: sanitizeClientErrorText(
      report.message,
      CLIENT_ERROR_LIMITS.maxMessageLength,
    ),
    ...(report.stack
      ? {
          stack: sanitizeClientErrorText(
            report.stack,
            CLIENT_ERROR_LIMITS.maxStackLength,
          ),
        }
      : {}),
    ...(report.route ? { route: sanitizeRoute(report.route) } : {}),
    ...(report.breadcrumbs
      ? {
          breadcrumbs: report.breadcrumbs.map((crumb) => ({
            ...crumb,
            route: sanitizeRoute(crumb.route),
          })),
        }
      : {}),
  };
}

async function readBoundedBodyText(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const rawLength = req.headers.get("content-length");
  if (rawLength) {
    const parsedLength = Number.parseInt(rawLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, error: "Payload too large" };
    }
  }

  if (!req.body) {
    return { ok: true, text: "" };
  }

  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel("Payload too large").catch(() => undefined);
        return { ok: false, error: "Payload too large" };
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return { ok: true, text: chunks.join("") };
  } catch {
    return { ok: false, error: "Invalid request body" };
  } finally {
    reader.releaseLock();
  }
}

async function parseClientErrorPayload(
  req: Request,
): Promise<
  { ok: true; data: ClientErrorReport } | { ok: false; error: string }
> {
  const bodyResult = await readBoundedBodyText(
    req,
    CLIENT_ERROR_LIMITS.maxPayloadBytes,
  );
  if (!bodyResult.ok) {
    return bodyResult;
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(bodyResult.text);
  } catch {
    return { ok: false, error: "Invalid JSON payload" };
  }

  const parsed = clientErrorReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, error: "Invalid client error report" };
  }

  return { ok: true, data: sanitizeReportForServer(parsed.data) };
}

async function resolveOptionalUserId(): Promise<string | undefined> {
  try {
    const session = await getCurrentSession();
    const userId = session?.user?.id;
    if (userId) {
      updateCorrelationContext({ userId });
    }
    return userId;
  } catch {
    return undefined;
  }
}

async function handlePost(req: Request): Promise<Response> {
  const rateLimit = checkClientErrorRateLimit(extractClientIp(req.headers));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many client error reports" },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  const payload = await parseClientErrorPayload(req);
  if (!payload.ok) {
    return NextResponse.json({ error: payload.error }, { status: 400 });
  }

  const userId = await resolveOptionalUserId();
  const report = payload.data;

  logger.error(
    {
      clientError: report,
      ...(userId ? { userId } : {}),
    },
    "Client error reported",
  );

  const activeSpan = trace.getActiveSpan();
  if (activeSpan) {
    activeSpan.addEvent("client.error", {
      "client.error.name": report.name,
      "client.error.scope": report.scope,
      ...(report.digest ? { "client.error.digest": report.digest } : {}),
      ...(report.route ? { "client.error.route": report.route } : {}),
    });
  }

  return NextResponse.json({ accepted: true }, { status: 202 });
}

/**
 * Ingests sanitized ClientErrorReport payloads for OpenTelemetry structured logging.
 */
export const POST = withObservability(handlePost, {
  route: "/api/observability/client-error",
  source: "client-error",
});
