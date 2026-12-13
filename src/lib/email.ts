async function sendWithResend(options: {
  to: string;
  subject: string;
  html: string;
}) {
  const { Resend } = await import("resend");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM ?? "no-reply@example.com";
  await resend.emails.send({ from, to: options.to, subject: options.subject, html: options.html });
}

export async function sendEmail(options: {
  to: string;
  subject: string;
  html: string;
}) {
  if (!process.env.RESEND_API_KEY) {
    console.log(`[email] to=${options.to} subject=${options.subject}`);
    console.log(options.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    return;
  }
  await sendWithResend(options);
}
