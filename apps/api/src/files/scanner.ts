import net from 'node:net';
import { config } from '../config';

/**
 * Optional ClamAV (clamd INSTREAM) scan. If CLAMAV_HOST is not configured the result is SKIPPED
 * and recorded as such — files are never reported as "clean" unless actually scanned.
 * Not exercised in automated tests (no clamd in CI).
 */
export async function scanBuffer(buf: Buffer): Promise<'CLEAN' | 'INFECTED' | 'SKIPPED'> {
  if (!config.clamavHost) return 'SKIPPED';
  const [host, portStr] = config.clamavHost.split(':');
  const port = Number(portStr || 3310);
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.write('zINSTREAM\0');
      const chunk = 64 * 1024;
      for (let i = 0; i < buf.length; i += chunk) {
        const part = buf.subarray(i, i + chunk);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
    let reply = '';
    socket.setTimeout(30_000, () => socket.destroy(new Error('ClamAV timeout')));
    socket.on('data', (d) => (reply += d.toString()));
    socket.on('end', () => resolve(/FOUND/.test(reply) ? 'INFECTED' : 'CLEAN'));
    socket.on('error', reject);
  });
}
