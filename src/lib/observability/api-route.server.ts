import "server-only";
import { runWithCorrelationContext } from "./context.server";
import { reportServerError } from "./error-reporter.server";
import { withSpan } from "./tracer.server";

export interface ApiObservabilityOptions {
  route: string;
  source?: string;
}

interface RequestLike {
  method?: string;
  headers?: {
    get(name: string): string | null;
  };
}

function extractRequestMeta(firstArg: unknown): {
  requestId: string;
  method: string;
} {
  const req =
    typeof firstArg === "object" && firstArg !== null
      ? (firstArg as RequestLike)
      : undefined;
  const incomingId = req?.headers?.get("x-request-id")?.trim();
  return {
    requestId: incomingId || crypto.randomUUID(),
    method: req?.method || "GET",
  };
}

function attachRequestIdHeader(
  response: Response,
  requestId: string,
): Response {
  try {
    response.headers.set("x-request-id", requestId);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.set("x-request-id", requestId);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

/**
 * Wraps a Next.js App Router API Route Handler with CorrelationContext,
 * x-request-id propagation, OpenTelemetry span tracking, and structured error reporting.
 */
export function withObservability<
  TArgs extends unknown[],
  TResponse extends Response,
>(
  handler: (...args: TArgs) => Promise<TResponse> | TResponse,
  options: ApiObservabilityOptions,
): (...args: TArgs) => Promise<Response> {
  const source = options.source ?? "api";

  return async (...args: TArgs): Promise<Response> => {
    const { requestId, method } = extractRequestMeta(args[0]);

    return runWithCorrelationContext({ requestId, source }, () =>
      withSpan(
        `HTTP ${method} ${options.route}`,
        {
          "http.route": options.route,
          "http.method": method,
          "request.id": requestId,
        },
        async (span) => {
          try {
            const response = await handler(...args);
            span.setAttribute("http.status_code", response.status);
            return attachRequestIdHeader(response, requestId);
          } catch (error) {
            await reportServerError(error, {
              source,
              route: options.route,
              method,
              requestId,
            });
            throw error;
          }
        },
      ),
    );
  };
}
