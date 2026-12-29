const PREFIX = 'data:application/mei+xml;base64,';

/**
 * Encode MEI as a data URI. `btoa` only takes characters up to U+00FF, one
 * byte each, so the text is converted to UTF-8 bytes first.
 */
export function meiToDataUri(mei: string): string {
  const bytes = new TextEncoder().encode(mei);
  const chunks: string[] = [];
  // In chunks: a whole page is too many arguments for one call.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
  }
  return PREFIX + btoa(chunks.join(''));
}

/**
 * Read the MEI fetched from an annotation body.
 *
 * Neon used to save pages without converting them to UTF-8, which wrote
 * characters such as "æ" as a single Latin-1 byte. That is not valid UTF-8, so
 * those pages can be told apart and still be read correctly.
 */
export async function readMei(
  uri: string,
  response: Response,
): Promise<string> {
  if (!uri.startsWith(PREFIX)) return response.text();

  const bytes = await response.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('latin1').decode(bytes);
  }
}
