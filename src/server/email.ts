import "server-only";
import { unavailable } from "@/server/http";

type Email = { to: string; subject: string; text: string };

/**
 * Email delivery. EMAIL_DRIVER=log writes the message to the server log and is refused in production.
 * No real provider is configured yet (blocker MB3): until one is added here, production answers 503
 * for anything that must send email.
 */
function driver() {
  const name = process.env.EMAIL_DRIVER;
  if (name === "log" && process.env.NODE_ENV !== "production") return "log" as const;
  return null;
}

export function assertEmailAvailable() {
  if (!driver()) throw unavailable("Email delivery is not configured yet. Please try again later.");
}

export async function sendEmail(email: Email) {
  if (driver() === "log") {
    console.info(`\n──── EMAIL (EMAIL_DRIVER=log, development only) ────\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n────────────────────────────────────────────────────\n`);
    return;
  }
  throw unavailable("Email delivery is not configured yet. Please try again later.");
}
