type ChunkReader = ReadableStreamDefaultReader<Uint8Array>;

/** Decodes the chunks of a body while their total size stays within `maxBytes`. */
class BoundedText {
  private text = '';
  private size = 0;
  private readonly decoder = new TextDecoder();

  constructor(private readonly maxBytes: number) {}

  /** The whole text, or `null` once the body exceeds the limit; the rest of the body is not read. */
  async read(body: ReadableStream<Uint8Array>): Promise<string | null> {
    const reader = body.getReader();
    await this.drain(reader);
    await cancelReader(reader);
    return this.size > this.maxBytes ? null : this.text + this.decoder.decode();
  }

  private async drain(reader: ChunkReader): Promise<void> {
    let more = true;
    while (more) {
      more = await this.pull(reader);
    }
  }

  private async pull(reader: ChunkReader): Promise<boolean> {
    const result = await reader.read();
    this.take(result);
    return this.wantsMore(result);
  }

  private take(result: ReadableStreamReadResult<Uint8Array>): void {
    if (!result.done) {
      this.add(result.value);
    }
  }

  private add(chunk: Uint8Array): void {
    const { byteLength } = chunk;
    this.size += byteLength;
    this.decodeWithinLimit(chunk);
  }

  // A chunk past the limit is not decoded; the body is answered with `null`.
  private decodeWithinLimit(chunk: Uint8Array): void {
    if (this.size <= this.maxBytes) {
      this.text += this.decoder.decode(chunk, { stream: true });
    }
  }

  private wantsMore(result: ReadableStreamReadResult<Uint8Array>): boolean {
    return !result.done && this.size <= this.maxBytes;
  }
}

function cancelReader(reader: ChunkReader): Promise<void> {
  return reader.cancel();
}

/** Reads the body as text, or `null` once it exceeds `maxBytes`, without reading the rest. */
export async function readText(request: Request, maxBytes: number): Promise<string | null> {
  const { body } = request;
  return body ? new BoundedText(maxBytes).read(body) : '';
}
