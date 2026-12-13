import { NextResponse } from "next/server";
import { z } from "zod";
import { withObservability } from "@/lib/observability/api-route.server";
import { updateCorrelationContext } from "@/lib/observability/context.server";
import { logger, maskEmail } from "@/lib/observability/logger.server";
import { escapeEmailHtml, getEmailSender } from "@/lib/email/transport.server";
import { resend } from "@/lib/email/resend";
import { getCurrentSession } from "@/lib/auth/session.server";
import { getAppConfig } from "@/lib/shared/app-config";

const sendEmailSchema = z.object({
  to: z.union([
    z.string().trim().email(),
    z.array(z.string().trim().email()).min(1),
  ]),
  subject: z.string().trim().min(1).max(200),
  html: z.string().min(1).optional(),
});

function maskRecipients(to: string | string[]): string[] {
  const list = Array.isArray(to) ? to : [to];
  return list.map((recipient) => maskEmail(recipient));
}

async function handlePost(req: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  updateCorrelationContext({ userId: session.user.id });

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }

  const parsed = sendEmailSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid request payload",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const maskedTo = maskRecipients(parsed.data.to);
  try {
    const from = getEmailSender();
    const appName = escapeEmailHtml(getAppConfig().name);
    const data = await resend.emails.send({
      from,
      to: parsed.data.to,
      subject: parsed.data.subject,
      html: parsed.data.html || `<p>Hello from ${appName}!</p>`,
    });

    if (data.error) {
      logger.error(
        {
          userId: session.user.id,
          to: maskedTo,
          errorName: data.error.name,
          errorMessage: data.error.message,
        },
        "Email send returned Resend error",
      );
    } else {
      logger.info(
        {
          userId: session.user.id,
          to: maskedTo,
          emailId: data.data?.id ?? null,
        },
        "Email sent via API",
      );
    }

    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error(
      { err, userId: session.user.id, to: maskedTo },
      "Failed to send email via API",
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Authenticated utility endpoint to send transactional emails via Resend.
 */
export const POST = withObservability(handlePost, {
  route: "/api/emails/send",
  source: "email",
});
