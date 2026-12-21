export const CHUNK_SIZE = 1024 * 1024;
// OpenAI's Responses API accepts less than 50 MB of files in one request.
export const MAX_FILE_SIZE = 49_999_999;
export const CONTEXT_PROVIDERS = ['openai', 'anthropic', 'gemini'] as const;
export type ContextProvider = typeof CONTEXT_PROVIDERS[number];

export function validFilename(value: unknown): value is string {
 return typeof value === 'string' && value.length > 0 && value.length <= 255 && /\.pdf$/i.test(value) && !/[\x00-\x1f\x7f/\\]/.test(value);
}

export function validChunk(bytes: Buffer, index: unknown, size: number): boolean {
 if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= Math.ceil(size / CHUNK_SIZE)) return false;
 const expected = Math.min(CHUNK_SIZE, size - index * CHUNK_SIZE);
 if (bytes.length !== expected) return false;
 if (index === 0 && !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return false;
 return true;
}
