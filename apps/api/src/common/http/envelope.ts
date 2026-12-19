/**
 * Response envelopes (TRD §6, recorded as D21). Every JSON response from /api/v1 has one of these shapes.
 */

/** One problem with the request. `path` is a dotted field path ("" for the whole body). */
export interface ApiErrorDetail {
  readonly path: string;
  readonly message: string;
  readonly code?: string;
}

export interface ApiErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details: readonly ApiErrorDetail[];
  /**
   * VALIDATION_FAILED only: first message per field path. Kept for the existing clients
   * (@lp/api-client `parseApiErrorBody`, docs/mobile/API_CONTRACTS.md) that read `error.fields`.
   */
  readonly fields?: Readonly<Record<string, string>>;
}

export interface ApiErrorEnvelope {
  readonly success: false;
  readonly error: ApiErrorBody;
  readonly requestId: string;
}

export interface PageMeta {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface CursorMeta {
  readonly limit: number;
  readonly nextCursor: string | null;
}

export type ApiMeta = Readonly<Record<string, unknown>> | PageMeta | CursorMeta;

export interface ApiSuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
  readonly meta?: ApiMeta;
  readonly requestId: string;
}

/**
 * Return this from a handler to attach `meta` (pagination and the like). Any other return value is
 * wrapped as `data` by the ResponseEnvelopeInterceptor.
 */
export class ApiResult<T> {
  readonly data: T;
  readonly meta: ApiMeta | undefined;

  constructor(data: T, meta?: ApiMeta) {
    this.data = data;
    this.meta = meta;
  }
}
