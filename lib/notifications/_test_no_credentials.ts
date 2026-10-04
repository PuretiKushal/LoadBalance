import { sendEmail } from "./email";
import { sendWhatsApp } from "./whatsapp";

async function main() {
  const emailResult = await sendEmail({ to: "test@example.com", subject: "Test", html: "<p>Test</p>" });
  if (emailResult.sent !== false) throw new Error("FAILED: expected sendEmail to report not-sent with no RESEND_API_KEY");
  if (!emailResult.reason.includes("RESEND_API_KEY")) {
    throw new Error(`FAILED: expected a clear reason mentioning the missing key, got: ${emailResult.reason}`);
  }
  console.log("  PASS: sendEmail with no RESEND_API_KEY fails clearly, doesn't throw, doesn't hang");

  const whatsappResult = await sendWhatsApp("+15551234567", "Test message");
  if (whatsappResult.sent !== false) throw new Error("FAILED: expected sendWhatsApp to report not-sent with no Twilio credentials");
  if (!whatsappResult.reason.includes("Twilio")) {
    throw new Error(`FAILED: expected a clear reason mentioning Twilio, got: ${whatsappResult.reason}`);
  }
  console.log("  PASS: sendWhatsApp with no Twilio credentials fails clearly, doesn't throw, doesn't hang");

  console.log("\nBoth notification senders degrade safely with no credentials configured.");
}

main();
