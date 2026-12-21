import type { CatalogEntry, Channel, VariableSpec } from "./notification-catalog.js";

/**
 * Template text uses `{{name}}` placeholders only: no expressions, loops or HTML. Every placeholder must
 * be one of the catalogue's variables for that template; values are plain text.
 */
const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;
const ANY_BRACES = /\{\{|\}\}/;

export const LIMITS: Record<Channel, { subject: number | null; body: number }> = {
  EMAIL: { subject: 200, body: 5000 },
  SMS: { subject: null, body: 1000 },
  PUSH: { subject: 65, body: 240 },
};

export interface TemplateText {
  readonly subject: string | null;
  readonly body: string;
}

export function placeholdersOf(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] as string);
}

/** Problems with staff-edited text, keyed by field ("subject" or "body"); empty when valid. */
export function validateTemplate(
  entry: CatalogEntry,
  channel: Channel,
  text: TemplateText,
): Record<string, string> {
  const problems: Record<string, string> = {};
  const names = new Map(entry.variables.map((variable) => [variable.name, variable]));
  const limits = LIMITS[channel];
  const check = (field: "subject" | "body", value: string) => {
    const leftover = value.replace(PLACEHOLDER, "");
    if (ANY_BRACES.test(leftover)) {
      problems[field] = "Use placeholders exactly as {{name}}; stray braces are not allowed.";
      return;
    }
    for (const name of placeholdersOf(value)) {
      const variable = names.get(name);
      if (!variable) {
        problems[field] =
          `{{${name}}} is not a variable of this template. Allowed: ${[...names.keys()].join(", ")}.`;
        return;
      }
      if (field === "subject" && variable.secret) {
        problems[field] = `{{${name}}} is secret and cannot appear in a subject or title.`;
        return;
      }
    }
  };
  if (limits.subject === null) {
    if (text.subject) problems.subject = "SMS templates have no subject.";
  } else if (!text.subject?.trim()) {
    problems.subject = "Enter a subject.";
  } else if (text.subject.length > limits.subject) {
    problems.subject = `At most ${limits.subject} characters.`;
  } else if (/[\r\n]/.test(text.subject)) {
    problems.subject = "The subject must be one line.";
  } else {
    check("subject", text.subject);
  }
  if (!text.body.trim()) problems.body = "Enter the message.";
  else if (text.body.length > limits.body) problems.body = `At most ${limits.body} characters.`;
  else check("body", text.body);
  return problems;
}

/** Problems with the values passed at enqueue time (a programming error if any; never staff input). */
export function validateVariables(entry: CatalogEntry, values: Record<string, string>): string[] {
  const problems: string[] = [];
  const specs = new Map(entry.variables.map((variable) => [variable.name, variable]));
  for (const name of Object.keys(values)) {
    if (!specs.has(name)) problems.push(`unknown variable ${name}`);
  }
  for (const spec of entry.variables) {
    const value = values[spec.name];
    if (value === undefined || value === "") {
      if (!spec.optional) problems.push(`missing variable ${spec.name}`);
      continue;
    }
    if (typeof value !== "string") problems.push(`variable ${spec.name} must be text`);
    else if (value.length > (spec.maxLength ?? 300)) problems.push(`variable ${spec.name} is too long`);
  }
  return problems;
}

export function splitSecrets(
  entry: CatalogEntry,
  values: Record<string, string>,
): { plain: Record<string, string>; secret: Record<string, string> } {
  const secretNames = new Set(
    entry.variables.filter((variable) => variable.secret).map((variable) => variable.name),
  );
  const plain: Record<string, string> = {};
  const secret: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) (secretNames.has(name) ? secret : plain)[name] = value;
  return { plain, secret };
}

/** Fills the placeholders. Subjects never contain line breaks, whatever the values hold. */
export function render(text: TemplateText, values: Record<string, string>): TemplateText {
  const fill = (template: string, oneLine: boolean) =>
    template.replace(PLACEHOLDER, (_match, name: string) => {
      const value = values[name] ?? "";
      return oneLine ? value.replace(/[\r\n]+/g, " ") : value;
    });
  return { subject: text.subject === null ? null : fill(text.subject, true), body: fill(text.body, false) };
}

/** Example values for a preview; secret variables are shown as a mask, never a real value. */
export function exampleValues(variables: readonly VariableSpec[]): Record<string, string> {
  return Object.fromEntries(
    variables.map((variable) => [variable.name, variable.secret ? "[secret]" : variable.example]),
  );
}

/** What logs and screens show instead of the address. */
export function maskRecipient(channel: Channel, recipient: string): string {
  if (channel === "EMAIL") {
    const at = recipient.lastIndexOf("@");
    if (at < 1) return "***";
    const local = recipient.slice(0, at);
    return `${local.slice(0, Math.min(2, local.length - 1) || 1)}***${recipient.slice(at)}`;
  }
  if (channel === "SMS")
    return recipient.length > 6 ? `${recipient.slice(0, 3)}******${recipient.slice(-4)}` : "***";
  return recipient.length > 12 ? `${recipient.slice(0, 6)}…${recipient.slice(-4)}` : "***";
}

/** Retry delay before attempt n+1: base × 2^(n−1), at most one hour. */
export function retryDelaySeconds(baseSeconds: number, attemptsMade: number): number {
  return Math.min(3_600, baseSeconds * 2 ** Math.max(0, attemptsMade - 1));
}
