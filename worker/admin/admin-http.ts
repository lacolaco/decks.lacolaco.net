import { SECURITY_HEADERS } from '../headers/security-headers';

/** A failure the form can show: the field it belongs to, and why. */
export interface FieldError {
  field: string;
  message: string;
}

export function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json' },
  });
}

export function failure(errors: readonly FieldError[], status: number): Response {
  return json({ errors }, status);
}

function bare(status: number, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(null, { status, headers: { ...SECURITY_HEADERS, ...headers } });
}

/** An error that carries the response a request is answered with. */
export interface Rejection extends Error {
  response: Response;
}

/** The error to throw to answer a request with `response` at once, from any depth of the handling. */
export function responseRejection(response: Response): Rejection {
  return Object.assign(new Error('The request was answered before it was handled.'), { response });
}

export function listRejection(errors: readonly FieldError[], status: number): Rejection {
  return responseRejection(failure(errors, status));
}

export function fieldRejection(field: string, message: string, status: number): Rejection {
  return listRejection([{ field, message }], status);
}

function isRejection(error: unknown): error is Rejection {
  return error instanceof Error && 'response' in error && error.response instanceof Response;
}

function assertRejection(error: unknown): asserts error is Rejection {
  if (!isRejection(error)) {
    throw error;
  }
}

function asRejection(error: unknown): Rejection {
  assertRejection(error);
  return error;
}

function rethrowRejection(error: unknown): void {
  if (isRejection(error)) {
    throw error;
  }
}

/** Runs `handle`. A rejection becomes its response; any other failure is not the handler's to answer and is thrown on. */
export async function answering(handle: () => Promise<Response>): Promise<Response> {
  try {
    return await handle();
  } catch (error) {
    const { response } = asRejection(error);
    return response;
  }
}

function failSave(error: unknown, logMessage: string): never {
  rethrowRejection(error);
  console.error(logMessage, error);
  throw fieldRejection('form', 'The deck could not be saved. Try again.', 500);
}

/** Runs `save`. A failure that is not already a rejection is logged and answered as HTTP 500. */
export async function guardingSave<T>(save: () => Promise<T>, logMessage: string): Promise<T> {
  try {
    return await save();
  } catch (error) {
    return failSave(error, logMessage);
  }
}

function assertMethod(request: Request, method: string): void {
  if (request.method !== method) {
    throw responseRejection(bare(405, { Allow: method }));
  }
}

function assertSameOrigin(request: Request, origin: string): void {
  if (request.headers.get('Origin') !== origin) {
    throw responseRejection(bare(403));
  }
}

/** Rejects a request that does not use `method` or does not come from `origin`. */
export function assertAllowedRequest(request: Request, method: string, origin: string): void {
  assertMethod(request, method);
  assertSameOrigin(request, origin);
}

interface HasHeaders {
  headers: Headers;
}

export function contentTypeOf(message: HasHeaders): string {
  return message.headers.get('Content-Type') ?? '';
}

export function assertContentType(contentType: string, prefix: string, message: string): void {
  if (!contentType.startsWith(prefix)) {
    throw fieldRejection('form', message, 400);
  }
}

function tooLargeRequest(): Rejection {
  return fieldRejection('form', 'The request is too large.', 413);
}

function assertDeclaredLength(length: number, maxBytes: number): void {
  if (!Number.isFinite(length) || length > maxBytes) {
    throw tooLargeRequest();
  }
}

/** Copies `chunk` into `bytes` at `offset` and returns the offset after it. */
function placeAt(bytes: Uint8Array, chunk: Uint8Array, offset: number): number {
  const { byteLength } = chunk;
  bytes.set(chunk, offset);
  return offset + byteLength;
}

/** The chunks of a body, as long as their total size stays within `maxBytes`. */
class BodyBuffer {
  private readonly chunks: Uint8Array[] = [];
  private size = 0;

  constructor(
    private readonly maxBytes: number,
    private readonly tooLarge: () => Error,
  ) {}

  async readFrom(body: ReadableStream<Uint8Array> | null): Promise<void> {
    if (body) {
      for await (const chunk of body) {
        this.add(chunk);
      }
    }
  }

  toBytes(): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(this.size);
    this.copyInto(bytes);
    return bytes;
  }

  private copyInto(bytes: Uint8Array): void {
    let offset = 0;
    for (const chunk of this.chunks) {
      offset = placeAt(bytes, chunk, offset);
    }
  }

  private add(chunk: Uint8Array): void {
    const { byteLength } = chunk;
    this.size += byteLength;
    this.assertWithinLimit();
    this.chunks.push(chunk);
  }

  private assertWithinLimit(): void {
    if (this.size > this.maxBytes) {
      throw this.tooLarge();
    }
  }
}

/** Reads the whole body, and throws `tooLarge()` once it exceeds `maxBytes`, without reading the rest. */
export async function readBytes(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  tooLarge: () => Error,
): Promise<Uint8Array<ArrayBuffer>> {
  const buffer = new BodyBuffer(maxBytes, tooLarge);
  await buffer.readFrom(body);
  return buffer.toBytes();
}

/** Reads the body of a request that is at most `maxBytes`, by its `Content-Length` and by what it sends. */
export async function readBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const { headers, body } = request;
  assertDeclaredLength(Number(headers.get('Content-Length')), maxBytes);
  return readBytes(body, maxBytes, tooLargeRequest);
}
