import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { Response } from 'express';
import multer from 'multer';

import type { Config } from './config.js';
import { badRequest } from './http/errors.js';

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSION: Record<ImageType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Detects the real image type from the file's first bytes (the declared type is not trusted). */
export function sniffImageType(bytes: Buffer): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/** Private photo storage on the server's disk. Files get random names and are only served to their owner. */
export function createUploads(config: Config) {
  const root = path.resolve(config.UPLOAD_DIR);

  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 10 },
  });

  return {
    /** Accepts one file in the multipart field `photo`. */
    single: parser.single('photo'),

    async save(file: Express.Multer.File | undefined): Promise<{ fileName: string; type: ImageType }> {
      if (!file) throw badRequest('Please attach a photo.', 'invalid_upload');
      const type = sniffImageType(file.buffer);
      if (!type) throw badRequest('Please use a JPEG, PNG or WebP photo.', 'invalid_upload');
      await mkdir(root, { recursive: true });
      const fileName = `${randomUUID()}.${EXTENSION[type]}`;
      await writeFile(path.join(root, fileName), file.buffer, { flag: 'wx' });
      return { fileName, type };
    },

    async remove(fileName: string | null | undefined) {
      if (!fileName || fileName !== path.basename(fileName)) return;
      await rm(path.join(root, fileName), { force: true });
    },

    pathOf(fileName: string) {
      return path.join(root, path.basename(fileName));
    },

    /** Sends a stored photo. Never cached by shared caches: it is patient data. */
    send(res: Response, fileName: string, type: string) {
      res.setHeader('Cache-Control', 'private, no-store');
      res.type(type);
      res.sendFile(path.basename(fileName), { root, dotfiles: 'deny' });
    },
  };
}

export type Uploads = ReturnType<typeof createUploads>;
