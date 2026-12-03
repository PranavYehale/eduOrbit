import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { config } from '../config';

export interface StorageDriver {
  readonly name: string;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  stream(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  /** Direct presigned URL if the backend supports it (S3); null → serve via the API's signed route. */
  presign(key: string, opts: { expiresIn: number; fileName: string; disposition: 'inline' | 'attachment'; contentType: string }): Promise<string | null>;
}

/** Local-disk driver for development. Files live outside the web root and are only served through signed API URLs. */
export class LocalStorage implements StorageDriver {
  readonly name = 'local';
  private readonly root = path.resolve(config.storage.localDir);

  private resolve(key: string) {
    const p = path.resolve(this.root, key);
    if (!p.startsWith(this.root + path.sep)) throw new Error('Invalid storage key');
    return p;
  }
  async put(key: string, data: Buffer) {
    const p = this.resolve(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data, { flag: 'wx' });
  }
  async stream(key: string) {
    const p = this.resolve(key);
    await fs.access(p);
    return createReadStream(p);
  }
  async delete(key: string) {
    await fs.rm(this.resolve(key), { force: true });
  }
  async presign() {
    return null;
  }
}

/**
 * S3-compatible driver (AWS S3, MinIO, Cloudflare R2…). Bucket must be private.
 * NOTE: implemented against the AWS SDK v3 API but not integration-tested in this repository's CI
 * (no bucket available). Verify with your provider before production use — see docs/deployment.md.
 */
export class S3Storage implements StorageDriver {
  readonly name = 's3';
  private readonly bucket = process.env.S3_BUCKET!;
  private readonly client = new S3Client({
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: !!process.env.S3_ENDPOINT,
    credentials: process.env.S3_ACCESS_KEY_ID
      ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '' }
      : undefined,
  });
  async put(key: string, data: Buffer, contentType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType, ServerSideEncryption: 'AES256' }));
  }
  async stream(key: string) {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return r.Body as Readable;
  }
  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async presign(key: string, o: { expiresIn: number; fileName: string; disposition: 'inline' | 'attachment'; contentType: string }) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `${o.disposition}; filename*=UTF-8''${encodeURIComponent(o.fileName)}`,
        ResponseContentType: o.contentType,
      }),
      { expiresIn: o.expiresIn },
    );
  }
}

export function createStorage(): StorageDriver {
  if (config.storage.driver === 's3') {
    if (!process.env.S3_BUCKET) throw new Error('STORAGE_DRIVER=s3 requires S3_BUCKET');
    return new S3Storage();
  }
  return new LocalStorage();
}
