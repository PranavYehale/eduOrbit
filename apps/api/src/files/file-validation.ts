import { fromBuffer } from 'file-type';

/** Extensions whose detected magic-byte type must match one of these detected extensions. */
const EXPECTED: Record<string, string[]> = {
  pdf: ['pdf'],
  png: ['png'],
  jpg: ['jpg'],
  jpeg: ['jpg'],
  gif: ['gif'],
  webp: ['webp'],
  docx: ['docx', 'zip'],
  xlsx: ['xlsx', 'zip'],
  pptx: ['pptx', 'zip'],
  zip: ['zip'],
  doc: ['cfb', 'doc'],
  xls: ['cfb', 'xls'],
  ppt: ['cfb', 'ppt'],
  mp4: ['mp4', 'm4v', 'mov'],
  webm: ['webm'],
  mp3: ['mp3'],
};
/** Plain-text formats: must NOT be detected as any binary type. */
const TEXT_EXT = new Set(['txt', 'md', 'csv', 'c', 'cpp', 'h', 'java', 'py', 'js', 'ts', 'json', 'ipynb', 'sql', 'html', 'css', 'xml', 'r', 'go', 'rs', 'kt', 'cs', 'php', 'rb', 'sh']);
const NEVER = new Set(['exe', 'dll', 'msi', 'elf', 'apk', 'dmg', 'bat', 'cmd', 'com', 'scr', 'jar', 'sh', 'ps1', 'vbs', 'js']);

export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

export function extensionOf(name: string) {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(name);
  return m ? m[1].toLowerCase() : '';
}

/** Strip directories, control chars and unsafe characters; keep a readable display name. */
export function safeDisplayName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim();
  return (cleaned || 'file').slice(0, 180);
}

export function mimeFor(ext: string, detected?: string) {
  if (detected) return detected;
  const map: Record<string, string> = {
    txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', ipynb: 'application/json',
    c: 'text/plain', cpp: 'text/plain', h: 'text/plain', java: 'text/plain', py: 'text/plain', js: 'text/plain', ts: 'text/plain', sql: 'text/plain',
    html: 'text/plain', css: 'text/plain', xml: 'text/plain',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * Validates the declared extension against the allowlist AND the actual content (magic bytes).
 * Returns the trusted MIME type to store/serve.
 */
export async function validateFileContent(buffer: Buffer, originalName: string, allowed: string[]): Promise<{ ok: true; ext: string; mime: string } | { ok: false; reason: string }> {
  const ext = extensionOf(originalName);
  if (!ext) return { ok: false, reason: 'File must have an extension' };
  if (!allowed.includes(ext)) return { ok: false, reason: `.${ext} files are not allowed here. Allowed: ${allowed.join(', ')}` };
  if (buffer.length === 0) return { ok: false, reason: 'File is empty' };
  const detected = await fromBuffer(buffer);
  if (detected && NEVER.has(detected.ext)) return { ok: false, reason: 'Executable files are not allowed' };
  if (TEXT_EXT.has(ext)) {
    if (detected) return { ok: false, reason: `File content does not look like a .${ext} text file` };
    if (buffer.subarray(0, 8000).includes(0)) return { ok: false, reason: `File content does not look like a .${ext} text file` };
    return { ok: true, ext, mime: mimeFor(ext) };
  }
  const expected = EXPECTED[ext];
  if (expected) {
    if (!detected || !expected.includes(detected.ext)) return { ok: false, reason: `File content does not match its .${ext} extension` };
    return { ok: true, ext, mime: detected.mime };
  }
  // Allowed extension we have no signature for (e.g. .ipynb handled above). Accept but serve as binary download.
  return { ok: true, ext, mime: detected?.mime ?? 'application/octet-stream' };
}
