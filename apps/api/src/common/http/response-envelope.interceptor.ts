import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
  StreamableFile,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { map, type Observable } from "rxjs";

import { ApiResult, type ApiSuccessEnvelope } from "./envelope.js";
import { requestIdOf } from "./request-id.js";

const RAW_RESPONSE = "lp:raw-response";

/**
 * Opt a handler out of the success envelope (file downloads, webhook acknowledgements whose body a
 * provider dictates). Errors are still enveloped by the exception filter.
 */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

/** Wraps every successful handler result as `{ success: true, data, meta?, requestId }`. */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  private readonly reflector: Reflector;

  constructor(reflector: Reflector) {
    this.reflector = reflector;
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const raw = this.reflector.getAllAndOverride<boolean | undefined>(RAW_RESPONSE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (raw) return next.handle();

    const requestId = requestIdOf(context.switchToHttp().getRequest());
    return next.handle().pipe(
      map((value: unknown) => {
        if (value instanceof StreamableFile) return value;
        const envelope: ApiSuccessEnvelope<unknown> =
          value instanceof ApiResult
            ? {
                success: true,
                data: value.data,
                ...(value.meta ? { meta: value.meta } : {}),
                requestId,
              }
            : { success: true, data: value ?? null, requestId };
        return envelope;
      }),
    );
  }
}
