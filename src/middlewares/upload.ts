import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { AppError } from '../utils/AppError';

const MAX_FILE_SIZE_BYTES = 3 * 1024 * 1024; // 3 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      callback(AppError.badRequest('Only JPEG, PNG, or WebP images are allowed.'));
      return;
    }
    callback(null, true);
  },
});

/**
 * Inspects file magic bytes to prevent spoofed Content-Type or renamed executables.
 */
export function detectImageMimeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return 'image/webp';
  }

  return null;
}

export interface RequestWithVerifiedProof extends Request {
  verifiedProofMime?: string;
}

export function uploadOptionalProof(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.header('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  upload.single('proof')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(AppError.badRequest('Payment screenshot must be 3 MB or smaller.'));
        return;
      }
      next(AppError.badRequest(`Upload error: ${err.message}`));
      return;
    }

    if (err) {
      next(err);
      return;
    }

    if (req.file) {
      const detectedMime = detectImageMimeFromMagicBytes(req.file.buffer);
      if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
        next(
          AppError.badRequest(
            'Invalid image file content. Please upload a real JPEG, PNG, or WebP screenshot.'
          )
        );
        return;
      }
      (req as RequestWithVerifiedProof).verifiedProofMime = detectedMime;
    }

    next();
  });
}
