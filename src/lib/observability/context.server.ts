import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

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
