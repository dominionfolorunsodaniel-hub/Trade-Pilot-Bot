type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

/**
 * Server-only transactional email helper using Resend's HTTP API.
 * Call only from authenticated or otherwise protected server-side workflows.
 * Do not create a public endpoint that lets arbitrary visitors send emails.
 */
export async function sendTransactionalEmail(input: SendEmailInput) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    throw new Error("Email service is not configured");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text
    }),
    cache: "no-store"
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(`Email provider rejected the request (${response.status})`);
  }

  return result as { id?: string };
}
