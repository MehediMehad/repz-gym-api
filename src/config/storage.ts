import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { AppError } from '../utils/AppError';
import { env } from './env';

let storageClient: SupabaseClient | null = null;

function getStorageClient(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw AppError.badRequest(
      'Payment screenshot storage is not configured on the server. Please submit without a screenshot or contact the gym.'
    );
  }

  if (!storageClient) {
    storageClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return storageClient;
}

export interface UploadProofResult {
  path: string;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Uploads a validated image buffer into the private Supabase Storage bucket
 * under a randomized UUID key. Never exposes user-supplied filenames.
 */
export async function uploadPaymentProof(
  buffer: Buffer,
  verifiedMimeType: string
): Promise<UploadProofResult> {
  const client = getStorageClient();
  const ext = MIME_TO_EXT[verifiedMimeType];
  if (!ext) {
    throw AppError.badRequest('Unsupported image type.');
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const objectPath = `payments/${year}/${month}/${crypto.randomUUID()}.${ext}`;

  const { error } = await client.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .upload(objectPath, buffer, {
      contentType: verifiedMimeType,
      upsert: false,
      cacheControl: '3600',
    });

  if (error) {
    throw new AppError(`Failed to upload payment proof: ${error.message}`, 502);
  }

  return { path: objectPath };
}

/**
 * Generates a short-lived signed URL so only authorized OWNER requests can view
 * payment screenshots stored inside the private bucket.
 */
export async function createPaymentProofSignedUrl(
  objectPath: string,
  expiresInSeconds = 600
): Promise<string | null> {
  if (!env.isStorageConfigured || !objectPath) {
    return null;
  }

  const client = getStorageClient();
  const { data, error } = await client.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .createSignedUrl(objectPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}
