import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";

export interface CorrelationContext {
  requestId?: string;
  traceId?: string;
  spanId?: string;
  userId?: string;
  locale?: string;
  source?: string;
}

const correlationStorage = new AsyncLocalStorage<CorrelationContext>();

/**
 * Runs a function inside a scoped AsyncLocalStorage CorrelationContext,
 * inheriting any active parent fields without mutating the outer context.
 */
export function runWithCorrelationContext<T>(
  context: CorrelationContext,
  fn: () => T,
): T {
  const parent = correlationStorage.getStore();
  const nextContext: CorrelationContext = {
    ...parent,
    ...context,
  };
  return correlationStorage.run(nextContext, fn);
}

/**
 * Returns the active request/job CorrelationContext if running inside a correlation scope.
 */
export function getCorrelationContext(): CorrelationContext | undefined {
  return correlationStorage.getStore();
}

/**
 * Enriches the active CorrelationContext in place (no-op outside a correlation scope).
 */
export function updateCorrelationContext(
  patch: Partial<CorrelationContext>,
): void {
  const store = correlationStorage.getStore();
  if (!store) {
    return;
  }
  Object.assign(store, patch);
}

async function readRequestIdFromHeaders(): Promise<string | undefined> {
  try {
    const requestHeaders = await headers();
    return requestHeaders.get("x-request-id")?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Runs a Server Action inside a CorrelationContext, reusing an active parent context
 * or safely reading `x-request-id` from `next/headers` (no-throw outside request scope).
 */
export async function runServerActionWithCorrelation<T>(
  userId: string | undefined,
  source: string,
  fn: () => Promise<T> | T,
): Promise<T> {
  const parent = correlationStorage.getStore();
  const requestId =
    parent?.requestId ??
    (await readRequestIdFromHeaders()) ??
    crypto.randomUUID();

  return runWithCorrelationContext(
    {
      requestId,
      ...(userId ? { userId } : {}),
      source: parent?.source ?? source,
    },
    fn,
  );
}
