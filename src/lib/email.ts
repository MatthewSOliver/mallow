type Email = { to: string; subject: string; html: string };

export async function sendEmail(message: Email) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") console.info("Email preview", message);
    else throw new Error("RESEND_API_KEY is required in production.");
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, ...message }),
  });
  if (!response.ok) throw new Error(`Email delivery failed: ${await response.text()}`);
}
