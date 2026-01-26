import COS from 'cos-nodejs-sdk-v5';
import type { Readable } from 'stream';

export interface COSConfig {
  secretId: string;
  secretKey: string;
  bucket: string;
  region: string;
  customDomain?: string; // 自定义域名，如 https://img.wemd.top
}

export class COSService {
  private cos: COS;
  private bucket: string;
  private region: string;
  private customDomain?: string;

  constructor(config: COSConfig) {
    this.cos = new COS({
      SecretId: config.secretId,
      SecretKey: config.secretKey,
    });
    this.bucket = config.bucket;
    this.region = config.region;
    this.customDomain = config.customDomain;
  }

  async uploadFile(
    file: Buffer | Readable,
    filename: string,
  ): Promise<{ url: string; key: string }> {
    const key = `images/${filename}`;

    return new Promise((resolve, reject) => {
      this.cos.putObject(
        {
          Bucket: this.bucket,
          Region: this.region,
          Key: key,
          Body: file,
        } satisfies COS.PutObjectParams,
        (err) => {
          if (err) {
            const errorDetail =
              typeof err.error === 'string'
                ? err.error
                : err.error instanceof Error
                  ? err.error.message
                  : undefined;
            const message = err.message ?? errorDetail ?? `COS upload failed`;
            reject(new Error(message));
          } else {
            // 如果配置了自定义域名，使用自定义域名
            const url = this.customDomain
              ? `${this.customDomain}/${key}`
              : `https://${this.bucket}.cos.${this.region}.myqcloud.com/${key}`;
            resolve({ url, key });
          }
        },
      );
    });
  }
}
