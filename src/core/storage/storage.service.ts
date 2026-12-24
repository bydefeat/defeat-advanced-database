import { BadRequestException, Global, Injectable, Module } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, resolve } from 'node:path';
import { config } from '@/config.js';

export const STORAGE_ROOT = resolve(config.storageDir);

@Injectable()
export class StorageService {
  async save(key: string, data: Buffer): Promise<string> {
    const rel = normalize(key).replace(/^([/\\])+/, '');
    const abs = join(STORAGE_ROOT, rel);
    if (!abs.startsWith(STORAGE_ROOT) || rel.includes('..')) throw new BadRequestException('Tên tệp không hợp lệ');
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, data);
    return rel.replaceAll('\\', '/');
  }

  url(key: string) {
    return `/files/${key}`;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
