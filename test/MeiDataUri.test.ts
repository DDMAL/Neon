/**
 * jsdom has no TextEncoder, TextDecoder or fetch.
 * @jest-environment node
 */
import { meiToDataUri, readMei } from '../src/utils/MeiDataUri';

const PREFIX = 'data:application/mei+xml;base64,';

async function read(uri: string): Promise<string> {
  return readMei(uri, await fetch(uri));
}

describe('MEI data URIs', () => {
  test.each([
    ['plain text', 'Ecce nomen'],
    ['characters below U+0100', 'cælum, éà'],
    ['characters above U+00FF', 'cœlum ◊ ℣ ā'],
    ['characters outside the basic plane', '𝄞'],
    ['a text longer than one chunk', 'aæœ𝄞'.repeat(20000)],
  ])('keep %s', async (_, mei) => {
    expect(await read(meiToDataUri(mei))).toBe(mei);
  });

  test('plain text is stored the same way as before', () => {
    expect(meiToDataUri('<mei/>')).toBe(PREFIX + btoa('<mei/>'));
  });

  test('pages saved as Latin-1 by older versions are still read', async () => {
    expect(await read(PREFIX + btoa('cælum'))).toBe('cælum');
  });
});
