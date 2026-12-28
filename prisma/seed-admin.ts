import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';

const BCRYPT_ROUNDS = 12;

function createSeedPrisma(): { prisma: PrismaClient; pool: Pool } {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL or DIRECT_URL is required to run seed-admin.');
  }
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  return { prisma: new PrismaClient({ adapter }), pool };
}

export async function seedAdmin(prisma: PrismaClient): Promise<void> {
  const fullName = process.env.SEED_OWNER_NAME?.trim() || 'Repz Gym Owner';
  const email = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const phone = process.env.SEED_OWNER_PHONE?.trim() || null;
  const password = process.env.SEED_OWNER_PASSWORD;

  if (!email || !password) {
    console.warn(
      '[seed-admin] Skipped: SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD must be set in environment.'
    );
    return;
  }

  if (password.length < 10) {
    throw new Error('SEED_OWNER_PASSWORD must be at least 10 characters long.');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const owner = await prisma.user.upsert({
    where: { email },
    update: {
      fullName,
      role: UserRole.OWNER,
      isActive: true,
      ...(phone ? { phone } : {}),
    },
    create: {
      fullName,
      email,
      phone,
      passwordHash,
      role: UserRole.OWNER,
      isActive: true,
    },
    select: {
      id: true,
      email: true,
      role: true,
    },
  });

  console.log(`[seed-admin] OWNER ready: ${owner.email} (${owner.id})`);
}

if (require.main === module) {
  const { prisma, pool } = createSeedPrisma();
  seedAdmin(prisma)
    .catch((err) => {
      console.error('[seed-admin] Failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
      await pool.end();
    });
}
