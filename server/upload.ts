import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from './config.ts';
import { HttpError, fail } from './util.ts';
import { UPLOAD_TYPES } from '../shared/constants.ts';

export const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdirSync(config.uploadDir, { recursive: true }); cb(null, config.uploadDir); },
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (UPLOAD_TYPES.includes(path.extname(file.originalname).toLowerCase())) cb(null, true);
    else cb(new HttpError(400, `Allowed file types: ${UPLOAD_TYPES.join(' ')}`));
  },
});

export const filePath = (stored: string) => path.join(config.uploadDir, path.basename(stored));
export const removeFile = (stored: string) => fs.rmSync(filePath(stored), { force: true });
export const hashFile = (stored: string) => crypto.createHash('sha256').update(fs.readFileSync(filePath(stored))).digest('hex');

const MAGIC: Record<string, number[]> = {
  '.pdf': [0x25, 0x50, 0x44, 0x46], '.png': [0x89, 0x50, 0x4e, 0x47], '.jpg': [0xff, 0xd8, 0xff], '.jpeg': [0xff, 0xd8, 0xff],
  '.docx': [0x50, 0x4b], '.xlsx': [0x50, 0x4b], '.pptx': [0x50, 0x4b],
};
/** Rejects (and deletes) a file whose content does not match its extension. */
export function checkContent(file: Express.Multer.File) {
  const magic = MAGIC[path.extname(file.filename)];
  const data = fs.readFileSync(file.path);
  if (magic ? magic.every((byte, i) => data[i] === byte) : !data.subarray(0, 4096).includes(0)) return;
  removeFile(file.filename);
  fail(400, 'The file content does not match its type.');
}
/** Multer reads the multipart file name as latin1; restore UTF-8. */
export const originalName = (file: Express.Multer.File) => Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255);
