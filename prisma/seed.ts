import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PlanDurationType, Prisma, PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { seedAdmin } from './seed-admin';

const DEFAULT_PLANS = [
  {
    name: 'Basic',
    slug: 'basic-monthly',
    description: 'Essential gym floor access with standard equipment.',
    durationType: PlanDurationType.MONTHLY,
    durationDays: 30,
    price: new Prisma.Decimal('1000.00'),
    benefits: ['Full gym floor access', 'Locker room access', 'Basic guidance'],
    sortOrder: 1,
  },
  {
    name: 'Standard',
    slug: 'standard-quarterly',
    description: 'Best starter value for consistent 3-month training.',
    durationType: PlanDurationType.QUARTERLY,
    durationDays: 90,
    price: new Prisma.Decimal('2700.00'),
    benefits: ['Full gym floor access', 'Personalized workout plan', 'Progress check-ins'],
    sortOrder: 2,
  },
  {
    name: 'Premium',
    slug: 'premium-half-yearly',
    description: '6-month transformation plan with trainer support.',
    durationType: PlanDurationType.HALF_YEARLY,
    durationDays: 180,
    price: new Prisma.Decimal('5000.00'),
    benefits: ['Unlimited gym access', 'Assigned trainer guidance', 'Custom workout plan'],
    sortOrder: 3,
  },
  {
    name: 'Yearly',
    slug: 'yearly-annual',
    description: 'Maximum savings for dedicated year-round members.',
    durationType: PlanDurationType.YEARLY,
    durationDays: 365,
    price: new Prisma.Decimal('9000.00'),
    benefits: [
      'Unlimited 12-month access',
      'Priority trainer support',
      'Full workout & progress tracking',
    ],
    sortOrder: 4,
  },
];

async function main(): Promise<void> {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL or DIRECT_URL is required to run seed.');
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.gymSettings.upsert({
      where: { singletonKey: 'DEFAULT' },
      update: {},
      create: {
        singletonKey: 'DEFAULT',
        name: 'Repz Gym',
        tagline: 'Train Smarter. Track Better. Grow Stronger.',
        description:
          'Modern single-gym fitness facility with smart QR attendance, dedicated trainers, and automated member care.',
        openHours: '6:00 AM - 10:30 PM',
      },
    });
    console.log('[seed] GymSettings ready.');

    await prisma.paymentSettings.upsert({
      where: { singletonKey: 'DEFAULT' },
      update: {},
      create: {
        singletonKey: 'DEFAULT',
        bkashLabel: 'Personal (Send Money)',
        nagadLabel: 'Personal (Send Money)',
        instructionsBn:
          'প্রদত্ত bKash বা Nagad পার্সোনাল নম্বরে Send Money করে আপনার Sender Number, Amount এবং TrxID সাবমিট করুন। অ্যাডমিন যাচাই করে কনফার্ম করলে আপনার মেম্বারশিপ Active হবে।',
        instructionsEn:
          'Send Money to the listed personal bKash or Nagad number, then submit your sender number, amount paid, and TrxID. Your membership activates after admin verification.',
      },
    });
    console.log('[seed] PaymentSettings ready.');

    for (const plan of DEFAULT_PLANS) {
      await prisma.membershipPlan.upsert({
        where: { slug: plan.slug },
        update: {
          name: plan.name,
          description: plan.description,
          durationType: plan.durationType,
          durationDays: plan.durationDays,
          price: plan.price,
          benefits: plan.benefits,
          sortOrder: plan.sortOrder,
        },
        create: {
          ...plan,
          isPublic: true,
          isActive: true,
        },
      });
    }
    console.log(`[seed] ${DEFAULT_PLANS.length} membership plans ready.`);

    await seedAdmin(prisma);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exitCode = 1;
});
