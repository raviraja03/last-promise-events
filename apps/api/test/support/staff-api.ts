import assert from "node:assert/strict";

export interface Reply {
  readonly status: number;
  readonly body: Record<string, any>;
}

let ipCounter = 0;
/** A fresh client IP per call by default (TRUST_PROXY=loopback), so per-IP throttles do not interfere. */
export const freshIp = () => {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

export class StaffApi {
  readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async call(
    method: string,
    path: string,
    options: { token?: string; body?: unknown; ip?: string } = {},
  ): Promise<Reply> {
    const headers: Record<string, string> = { "X-Forwarded-For": options.ip ?? freshIp() };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${this.baseUrl}/api/v1${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
  }

  get = (path: string, token?: string) => this.call("GET", path, { token });
  post = (path: string, body: unknown, token?: string) => this.call("POST", path, { body, token });

  /**
   * The dev outbox, read the way a developer does: directly from this machine with no forwarding header
   * (the outbox refuses forwarded requests, D29), so this call does not go through call().
   */
  async outbox(headers: Record<string, string> = {}): Promise<Reply> {
    const response = await fetch(`${this.baseUrl}/api/v1/dev/outbox`, { headers });
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, any>) : {} };
  }

  /** The newest dev-outbox message to an address, and the token in its link. */
  async outboxToken(to: string, template: string): Promise<string> {
    const reply = await this.outbox();
    assert.equal(reply.status, 200);
    const message = (reply.body.data as { to: string; template: string; text: string }[]).find(
      (entry) => entry.to === to && entry.template === template,
    );
    assert.ok(message, `no ${template} e-mail to ${to}`);
    const match = /[?&]token=([^\s&]+)/.exec(message.text);
    assert.ok(match);
    return decodeURIComponent(match[1]!);
  }
}

/** A staff member as the tests drive them: credentials and current tokens. */
export class StaffUser {
  readonly email: string;
  password: string;
  accessToken = "";
  refreshToken = "";
  sessionId = "";
  id = "";

  constructor(email: string, password: string) {
    this.email = email;
    this.password = password;
  }

  adopt(body: Record<string, any>): void {
    assert.equal(body.status, "AUTHENTICATED");
    this.accessToken = body.accessToken as string;
    this.refreshToken = body.refreshToken as string;
    this.sessionId = body.sessionId as string;
  }
}

/** Full sign-in: password only (D31). */
export async function signIn(api: StaffApi, user: StaffUser): Promise<StaffUser> {
  const login = await api.post("/admin/auth/login", { email: user.email, password: user.password });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const data = login.body.data as Record<string, any>;
  user.adopt(data);
  const session = await api.get("/admin/auth/session", user.accessToken);
  assert.equal(session.status, 200);
  user.id = session.body.data.staff.id as string;
  return user;
}
