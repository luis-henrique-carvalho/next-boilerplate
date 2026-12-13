import { isSpanContextValid, trace } from "@opentelemetry/api";
import { Inngest, InngestMiddleware, type EventPayload } from "inngest";
import { getCorrelationContext } from "@/lib/observability/context.server";
import {
  extractCorrelationFromEventData,
  type CorrelationMetadata,
} from "./events";

const PLACEHOLDER_EVENT_KEY = "your_inngest_event_key_here";

const rawEventKey = process.env.INNGEST_EVENT_KEY?.trim();
const hasLiveEventKey = Boolean(
  rawEventKey && rawEventKey !== PLACEHOLDER_EVENT_KEY,
);

function buildOutgoingCorrelation(): CorrelationMetadata | undefined {
  const correlation = getCorrelationContext();
  const spanContext = trace.getActiveSpan()?.spanContext();
  const activeTraceId =
    spanContext && isSpanContextValid(spanContext)
      ? spanContext.traceId
      : correlation?.traceId;

  const result: CorrelationMetadata = {
    ...(correlation?.requestId ? { requestId: correlation.requestId } : {}),
    ...(activeTraceId ? { traceId: activeTraceId } : {}),
    ...(correlation?.userId ? { userId: correlation.userId } : {}),
    ...(correlation?.locale ? { locale: correlation.locale } : {}),
  };

  return Object.keys(result).length > 0 ? result : undefined;
}

function attachCorrelationToPayload(
  payload: EventPayload,
  outgoing: CorrelationMetadata,
): EventPayload {
  if (
    payload.data !== undefined &&
    (typeof payload.data !== "object" ||
      payload.data === null ||
      Array.isArray(payload.data))
  ) {
    return payload;
  }

  const dataRecord = (payload.data ?? {}) as Record<string, unknown>;
  const existing = extractCorrelationFromEventData({
    correlation: dataRecord.correlation,
  });

  return {
    ...payload,
    data: {
      ...dataRecord,
      correlation: {
        ...outgoing,
        ...existing,
      },
    },
  };
}

/**
 * Propagates active CorrelationContext and OpenTelemetry traceId into outgoing
 * Inngest events and surfaces extracted correlation metadata on incoming runs.
 */
export const inngestCorrelationMiddleware = new InngestMiddleware({
  name: "NotebookAi: CorrelationContext",
  init() {
    return {
      onSendEvent() {
        return {
          transformInput({ payloads }) {
            const outgoing = buildOutgoingCorrelation();
            if (!outgoing) {
              return undefined;
            }
            return {
              payloads: payloads.map((payload) =>
                attachCorrelationToPayload(payload, outgoing),
              ),
            };
          },
        };
      },
      onFunctionRun({ ctx }) {
        const correlation = extractCorrelationFromEventData(ctx.event.data);
        return {
          transformInput() {
            return {
              ctx: { correlation },
            };
          },
        };
      },
    };
  },
});

// Create an Inngest client to send and receive events
export const inngest = new Inngest({
  id: "fastnext-app",
  eventKey: hasLiveEventKey ? rawEventKey : undefined,
  isDev:
    process.env.INNGEST_DEV === "1" ||
    (process.env.NODE_ENV === "development" && !hasLiveEventKey),
  baseUrl: process.env.INNGEST_BASE_URL?.trim() || undefined,
  middleware: [inngestCorrelationMiddleware],
});
