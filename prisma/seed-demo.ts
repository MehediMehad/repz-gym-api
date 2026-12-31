import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AnnouncementPriority,
  AttendanceMethod,
  DayOfWeek,
  ExpenseCategory,
  FreezeStatus,
  MemberExpenseCategory,
  MemberStatus,
  MembershipStatus,
  PaymentMethod,
  PaymentSubmittedBy,
  PlanDurationType,
  Prisma,
  PrismaClient,
  SessionStatus,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Pool } from 'pg';

const BCRYPT_ROUNDS = 12;
const DAY_MS = 24 * 60 * 60 * 1000;

const LOGIN_ACCOUNTS = {
  manager: {
    fullName: 'Mahmudul Hasan',
    email: 'manager.demo@repzgym.com',
    phone: '01700000002',
    password: process.env.DEMO_MANAGER_PASSWORD || 'ManagerDemo@2026',
  },
  trainer: {
    fullName: 'Imran Chowdhury',
    email: 'trainer.demo@repzgym.com',
    phone: '01700000003',
    password: process.env.DEMO_TRAINER_PASSWORD || 'TrainerDemo@2026',
  },
  trainer2: {
    fullName: 'Kamrul Islam',
    email: 'kamrul.trainer@repzgym.com',
    phone: '01700000023',
    password: process.env.DEMO_TRAINER_PASSWORD || 'TrainerDemo@2026',
  },
  trainer3: {
    fullName: 'Tariqul Islam',
    email: 'tariqul.trainer@repzgym.com',
    phone: '01700000024',
    password: process.env.DEMO_TRAINER_PASSWORD || 'TrainerDemo@2026',
  },
  member: {
    fullName: 'Rafiul Islam',
    email: 'member.demo@repzgym.com',
    phone: '01700000004',
    password: process.env.DEMO_MEMBER_PASSWORD || 'MemberDemo@2026',
  },
};

function dateOnly(offsetDays = 0): Date {
  const now = new Date();
  const shifted = new Date(now.getTime() + offsetDays * DAY_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return new Date(`${y}-${m}-${d}T00:00:00.000Z`);
}

function monthDateOnly(monthsAgo: number, dayOfMonth = 10): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, dayOfMonth));
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

function daysAhead(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

function atTimeOnOffset(offsetDays: number, hourUtc: number, minute = 0): Date {
  const base = dateOnly(offsetDays);
  return new Date(base.getTime() + (hourUtc * 60 + minute) * 60000);
}

function createSeedPrisma(): { prisma: PrismaClient; pool: Pool } {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL or DIRECT_URL is required to run seed-demo.');
  }
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  return { prisma: new PrismaClient({ adapter }), pool };
}

async function cleanupOldDemoLabels(prisma: PrismaClient): Promise<void> {
  const titleReplacements: Array<{
    table: 'workoutPlan' | 'dietPlan' | 'announcement' | 'expense';
    from: string;
    to: string;
  }> = [
    {
      table: 'workoutPlan',
      from: 'Beginner Full Body 3-Day (Demo)',
      to: 'Beginner Full Body 3-Day',
    },
    { table: 'dietPlan', from: 'Muscle Gain 2400 kcal (Demo)', to: 'Muscle Gain 2400 kcal' },
    {
      table: 'announcement',
      from: 'Weekly Off & Holiday Schedule (Demo)',
      to: 'Weekly Off & Holiday Schedule',
    },
    {
      table: 'announcement',
      from: '30-Day Transformation Challenge (Demo)',
      to: '30-Day Transformation Challenge',
    },
    {
      table: 'announcement',
      from: 'New Cable Crossover Machine Installed (Demo)',
      to: 'New Cable Crossover Machine Installed',
    },
    { table: 'expense', from: 'Monthly Gym Rent (Demo)', to: 'Monthly Gym Rent' },
    { table: 'expense', from: 'Electricity & AC Bill (Demo)', to: 'Electricity & AC Bill' },
    { table: 'expense', from: 'Staff Salary (Demo)', to: 'Staff Salary' },
    { table: 'expense', from: 'Dumbbell Rack Maintenance (Demo)', to: 'Dumbbell Rack Maintenance' },
  ];

  for (const r of titleReplacements) {
    if (r.table === 'workoutPlan') {
      await prisma.workoutPlan.updateMany({ where: { title: r.from }, data: { title: r.to } });
    } else if (r.table === 'dietPlan') {
      await prisma.dietPlan.updateMany({ where: { title: r.from }, data: { title: r.to } });
    } else if (r.table === 'announcement') {
      await prisma.announcement.updateMany({ where: { title: r.from }, data: { title: r.to } });
    } else {
      await prisma.expense.updateMany({ where: { title: r.from }, data: { title: r.to } });
    }
  }
}

async function cleanupDuplicatePlans(prisma: PrismaClient): Promise<void> {
  const migrations: Array<{ fromSlug: string; toSlug: string }> = [
    { fromSlug: 'pro-half-yearly', toSlug: 'premium-half-yearly' },
    { fromSlug: 'vip-yearly', toSlug: 'yearly-annual' },
  ];

  for (const m of migrations) {
    const oldPlan = await prisma.membershipPlan.findUnique({ where: { slug: m.fromSlug } });
    const targetPlan = await prisma.membershipPlan.findUnique({ where: { slug: m.toSlug } });
    if (oldPlan && targetPlan) {
      await prisma.membership.updateMany({
        where: { planId: oldPlan.id },
        data: { planId: targetPlan.id },
      });
      await prisma.membershipPlan.delete({ where: { id: oldPlan.id } });
    }
  }
}

async function seedDemo(prisma: PrismaClient): Promise<void> {
  console.log('[seed-demo] Seeding comprehensive Repz Gym data (existing OWNER untouched)...');
  await cleanupOldDemoLabels(prisma);
  await cleanupDuplicatePlans(prisma);

  const existingOwner = await prisma.user.findFirst({
    where: { role: UserRole.OWNER },
    select: { id: true, email: true },
  });
  if (!existingOwner) {
    throw new Error('No existing OWNER account found. Create your OWNER account first.');
  }

  // 1. Staff & Member Users
  const [managerHash, trainerHash, memberHash] = await Promise.all([
    bcrypt.hash(LOGIN_ACCOUNTS.manager.password, BCRYPT_ROUNDS),
    bcrypt.hash(LOGIN_ACCOUNTS.trainer.password, BCRYPT_ROUNDS),
    bcrypt.hash(LOGIN_ACCOUNTS.member.password, BCRYPT_ROUNDS),
  ]);

  const managerUser = await prisma.user.upsert({
    where: { email: LOGIN_ACCOUNTS.manager.email },
    update: { fullName: LOGIN_ACCOUNTS.manager.fullName, role: UserRole.MANAGER, isActive: true },
    create: {
      fullName: LOGIN_ACCOUNTS.manager.fullName,
      email: LOGIN_ACCOUNTS.manager.email,
      phone: LOGIN_ACCOUNTS.manager.phone,
      passwordHash: managerHash,
      role: UserRole.MANAGER,
      isActive: true,
    },
  });

  const trainerUser = await prisma.user.upsert({
    where: { email: LOGIN_ACCOUNTS.trainer.email },
    update: { fullName: LOGIN_ACCOUNTS.trainer.fullName, role: UserRole.TRAINER, isActive: true },
    create: {
      fullName: LOGIN_ACCOUNTS.trainer.fullName,
      email: LOGIN_ACCOUNTS.trainer.email,
      phone: LOGIN_ACCOUNTS.trainer.phone,
      passwordHash: trainerHash,
      role: UserRole.TRAINER,
      isActive: true,
    },
  });

  const trainer2User = await prisma.user.upsert({
    where: { email: LOGIN_ACCOUNTS.trainer2.email },
    update: { fullName: LOGIN_ACCOUNTS.trainer2.fullName, role: UserRole.TRAINER, isActive: true },
    create: {
      fullName: LOGIN_ACCOUNTS.trainer2.fullName,
      email: LOGIN_ACCOUNTS.trainer2.email,
      phone: LOGIN_ACCOUNTS.trainer2.phone,
      passwordHash: trainerHash,
      role: UserRole.TRAINER,
      isActive: true,
    },
  });

  const trainer3User = await prisma.user.upsert({
    where: { email: LOGIN_ACCOUNTS.trainer3.email },
    update: { fullName: LOGIN_ACCOUNTS.trainer3.fullName, role: UserRole.TRAINER, isActive: true },
    create: {
      fullName: LOGIN_ACCOUNTS.trainer3.fullName,
      email: LOGIN_ACCOUNTS.trainer3.email,
      phone: LOGIN_ACCOUNTS.trainer3.phone,
      passwordHash: trainerHash,
      role: UserRole.TRAINER,
      isActive: true,
    },
  });

  const memberUser = await prisma.user.upsert({
    where: { email: LOGIN_ACCOUNTS.member.email },
    update: { fullName: LOGIN_ACCOUNTS.member.fullName, role: UserRole.MEMBER, isActive: true },
    create: {
      fullName: LOGIN_ACCOUNTS.member.fullName,
      email: LOGIN_ACCOUNTS.member.email,
      phone: LOGIN_ACCOUNTS.member.phone,
      passwordHash: memberHash,
      role: UserRole.MEMBER,
      isActive: true,
    },
  });

  // 2. Trainers & Weekly Schedules (3 trainers)
  const trainer = await prisma.trainer.upsert({
    where: { userId: trainerUser.id },
    update: {
      specialization: 'Strength & Conditioning',
      bio: 'Certified strength coach with 5+ years of transformation and hypertrophy coaching at Repz Gym.',
      experienceYrs: 5,
      schedule: 'Sat–Thu, Morning & Evening Shifts',
      isPublic: true,
      isActive: true,
    },
    create: {
      userId: trainerUser.id,
      specialization: 'Strength & Conditioning',
      bio: 'Certified strength coach with 5+ years of transformation and hypertrophy coaching at Repz Gym.',
      experienceYrs: 5,
      schedule: 'Sat–Thu, Morning & Evening Shifts',
      isPublic: true,
      isActive: true,
    },
  });

  const trainer2 = await prisma.trainer.upsert({
    where: { userId: trainer2User.id },
    update: {
      specialization: 'Fat Loss & Mobility',
      bio: 'Specializes in sustainable fat loss, HIIT conditioning, and posture correction.',
      experienceYrs: 4,
      schedule: 'Sat–Thu, 4:00 PM – 9:00 PM',
      isPublic: true,
      isActive: true,
    },
    create: {
      userId: trainer2User.id,
      specialization: 'Fat Loss & Mobility',
      bio: 'Specializes in sustainable fat loss, HIIT conditioning, and posture correction.',
      experienceYrs: 4,
      schedule: 'Sat–Thu, 4:00 PM – 9:00 PM',
      isPublic: true,
      isActive: true,
    },
  });

  const trainer3 = await prisma.trainer.upsert({
    where: { userId: trainer3User.id },
    update: {
      specialization: 'CrossFit & Functional Training',
      bio: 'Focuses on athletic performance, core stability, and injury-free functional strength.',
      experienceYrs: 6,
      schedule: 'Sun–Thu, 7:00 AM – 11:00 AM & 6:00 PM – 9:00 PM',
      isPublic: true,
      isActive: true,
    },
    create: {
      userId: trainer3User.id,
      specialization: 'CrossFit & Functional Training',
      bio: 'Focuses on athletic performance, core stability, and injury-free functional strength.',
      experienceYrs: 6,
      schedule: 'Sun–Thu, 7:00 AM – 11:00 AM & 6:00 PM – 9:00 PM',
      isPublic: true,
      isActive: true,
    },
  });

  if ((await prisma.trainerAvailability.count({ where: { trainerId: trainer.id } })) === 0) {
    await prisma.trainerAvailability.createMany({
      data: [
        {
          trainerId: trainer.id,
          dayOfWeek: DayOfWeek.SATURDAY,
          startTime: '06:00',
          endTime: '10:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '06:00',
          endTime: '10:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer.id,
          dayOfWeek: DayOfWeek.WEDNESDAY,
          startTime: '06:00',
          endTime: '10:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer.id,
          dayOfWeek: DayOfWeek.SUNDAY,
          startTime: '17:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 1,
          isActive: true,
        },
        {
          trainerId: trainer.id,
          dayOfWeek: DayOfWeek.TUESDAY,
          startTime: '17:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 1,
          isActive: true,
        },
        {
          trainerId: trainer.id,
          dayOfWeek: DayOfWeek.THURSDAY,
          startTime: '17:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 1,
          isActive: true,
        },
      ],
    });
  }

  if ((await prisma.trainerAvailability.count({ where: { trainerId: trainer2.id } })) === 0) {
    await prisma.trainerAvailability.createMany({
      data: [
        {
          trainerId: trainer2.id,
          dayOfWeek: DayOfWeek.SATURDAY,
          startTime: '16:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer2.id,
          dayOfWeek: DayOfWeek.SUNDAY,
          startTime: '16:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer2.id,
          dayOfWeek: DayOfWeek.TUESDAY,
          startTime: '16:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer2.id,
          dayOfWeek: DayOfWeek.THURSDAY,
          startTime: '16:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
      ],
    });
  }

  if ((await prisma.trainerAvailability.count({ where: { trainerId: trainer3.id } })) === 0) {
    await prisma.trainerAvailability.createMany({
      data: [
        {
          trainerId: trainer3.id,
          dayOfWeek: DayOfWeek.SUNDAY,
          startTime: '07:00',
          endTime: '11:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer3.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '07:00',
          endTime: '11:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer3.id,
          dayOfWeek: DayOfWeek.WEDNESDAY,
          startTime: '07:00',
          endTime: '11:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer3.id,
          dayOfWeek: DayOfWeek.TUESDAY,
          startTime: '18:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
        {
          trainerId: trainer3.id,
          dayOfWeek: DayOfWeek.THURSDAY,
          startTime: '18:00',
          endTime: '21:00',
          slotMinutes: 60,
          maxPerSlot: 2,
          isActive: true,
        },
      ],
    });
  }

  // 3. Membership Plans (reuse canonical slugs from seed.ts — no duplicates)
  const planDefs = [
    {
      slug: 'basic-monthly',
      name: 'Basic',
      durationType: PlanDurationType.MONTHLY,
      durationDays: 30,
      price: 1000,
      benefits: ['Full gym floor access', 'Locker room access', 'Basic guidance'],
      sortOrder: 1,
    },
    {
      slug: 'standard-quarterly',
      name: 'Standard',
      durationType: PlanDurationType.QUARTERLY,
      durationDays: 90,
      price: 2700,
      benefits: ['Full gym floor access', 'Personalized workout plan', 'Progress check-ins'],
      sortOrder: 2,
    },
    {
      slug: 'premium-half-yearly',
      name: 'Premium',
      durationType: PlanDurationType.HALF_YEARLY,
      durationDays: 180,
      price: 5000,
      benefits: ['Unlimited gym access', 'Assigned trainer guidance', 'Custom workout plan'],
      sortOrder: 3,
    },
    {
      slug: 'yearly-annual',
      name: 'Yearly',
      durationType: PlanDurationType.YEARLY,
      durationDays: 365,
      price: 9000,
      benefits: [
        'Unlimited 12-month access',
        'Priority trainer support',
        'Full workout & progress tracking',
      ],
      sortOrder: 4,
    },
  ];

  const plans = [];
  for (const p of planDefs) {
    const plan = await prisma.membershipPlan.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        slug: p.slug,
        name: p.name,
        durationType: p.durationType,
        durationDays: p.durationDays,
        price: new Prisma.Decimal(p.price.toFixed(2)),
        benefits: p.benefits,
        isPublic: true,
        isActive: true,
        sortOrder: p.sortOrder,
      },
    });
    plans.push(plan);
  }
  const [basicPlan, standardPlan, proPlan, vipPlan] = plans;

  // 4. Realistic Members (16 members across ACTIVE, PENDING, EXPIRED, INACTIVE)
  const memberSpecs = [
    {
      email: LOGIN_ACCOUNTS.member.email,
      userId: memberUser.id,
      code: 'RG-2026-1001',
      fullName: LOGIN_ACCOUNTS.member.fullName,
      phone: LOGIN_ACCOUNTS.member.phone,
      address: 'Mirpur-10, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 150,
      lastCheckInDaysAgo: 0,
    },
    {
      email: 'tanvir.hasan@example.com',
      userId: null,
      code: 'RG-2026-1002',
      fullName: 'Tanvir Hasan',
      phone: '01700000012',
      address: 'Dhanmondi-27, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 25,
      lastCheckInDaysAgo: 1,
    },
    {
      email: 'sadia.akter@example.com',
      userId: null,
      code: 'RG-2026-1003',
      fullName: 'Sadia Akter',
      phone: '01700000013',
      address: 'Uttara Sector-7, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 95,
      lastCheckInDaysAgo: 12,
    },
    {
      email: 'naimur.rahman@example.com',
      userId: null,
      code: 'RG-2026-1004',
      fullName: 'Naimur Rahman',
      phone: '01700000014',
      address: 'Mohammadpur, Dhaka',
      trainerId: null,
      status: MemberStatus.PENDING,
      joinDaysAgo: 1,
      lastCheckInDaysAgo: null,
    },
    {
      email: 'farhana.kabir@example.com',
      userId: null,
      code: 'RG-2026-1005',
      fullName: 'Farhana Kabir',
      phone: '01700000015',
      address: 'Banani, Dhaka',
      trainerId: trainer2.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 70,
      lastCheckInDaysAgo: 0,
    },
    {
      email: 'shafiq.alam@example.com',
      userId: null,
      code: 'RG-2026-1006',
      fullName: 'Shafiq Alam',
      phone: '01700000016',
      address: 'Mirpur-2, Dhaka',
      trainerId: trainer2.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 50,
      lastCheckInDaysAgo: 9,
    },
    {
      email: 'rakib.hossain@example.com',
      userId: null,
      code: 'RG-2026-1007',
      fullName: 'Rakib Hossain',
      phone: '01700000017',
      address: 'Farmgate, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 140,
      lastCheckInDaysAgo: 0,
    },
    {
      email: 'tasnim.jahan@example.com',
      userId: null,
      code: 'RG-2026-1008',
      fullName: 'Tasnim Jahan',
      phone: '01700000018',
      address: 'Gulshan-1, Dhaka',
      trainerId: null,
      status: MemberStatus.PENDING,
      joinDaysAgo: 0,
      lastCheckInDaysAgo: null,
    },
    {
      email: 'mehedi.hasan@example.com',
      userId: null,
      code: 'RG-2026-1009',
      fullName: 'Mehedi Hasan',
      phone: '01700000019',
      address: 'Bashundhara R/A, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 110,
      lastCheckInDaysAgo: 0,
    },
    {
      email: 'nusrat.jahan@example.com',
      userId: null,
      code: 'RG-2026-1010',
      fullName: 'Nusrat Jahan',
      phone: '01700000020',
      address: 'Baridhara DOHS, Dhaka',
      trainerId: trainer2.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 85,
      lastCheckInDaysAgo: 1,
    },
    {
      email: 'arif.khan@example.com',
      userId: null,
      code: 'RG-2026-1011',
      fullName: 'Arifuzzaman Khan',
      phone: '01700000021',
      address: 'Shyamoli, Dhaka',
      trainerId: trainer3.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 62,
      lastCheckInDaysAgo: 0,
    },
    {
      email: 'laboni.akter@example.com',
      userId: null,
      code: 'RG-2026-1012',
      fullName: 'Laboni Akter',
      phone: '01700000022',
      address: 'Kallyanpur, Dhaka',
      trainerId: trainer3.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 40,
      lastCheckInDaysAgo: 2,
    },
    {
      email: 'sajid.rahman@example.com',
      userId: null,
      code: 'RG-2026-1013',
      fullName: 'Sajid Rahman',
      phone: '01700000025',
      address: 'Badda, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.EXPIRED,
      joinDaysAgo: 75,
      lastCheckInDaysAgo: 15,
    },
    {
      email: 'fariha.islam@example.com',
      userId: null,
      code: 'RG-2026-1014',
      fullName: 'Fariha Islam',
      phone: '01700000026',
      address: 'Rampura, Dhaka',
      trainerId: trainer2.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 87,
      lastCheckInDaysAgo: 1,
    },
    {
      email: 'zahin.ahmed@example.com',
      userId: null,
      code: 'RG-2026-1015',
      fullName: 'Zahin Ahmed',
      phone: '01700000027',
      address: 'Khilgaon, Dhaka',
      trainerId: null,
      status: MemberStatus.PENDING,
      joinDaysAgo: 2,
      lastCheckInDaysAgo: null,
    },
    {
      email: 'ruma.begum@example.com',
      userId: null,
      code: 'RG-2026-1016',
      fullName: 'Ruma Begum',
      phone: '01700000028',
      address: 'Malibagh, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joinDaysAgo: 55,
      lastCheckInDaysAgo: 18,
    },
  ];

  const memberByCode = new Map<string, { id: string }>();
  for (const spec of memberSpecs) {
    const existingByPhone = await prisma.member.findUnique({ where: { phone: spec.phone } });
    if (existingByPhone) {
      const updated = await prisma.member.update({
        where: { id: existingByPhone.id },
        data: {
          fullName: spec.fullName,
          email: spec.email,
          address: spec.address,
          trainerId: spec.trainerId,
          status: spec.status,
          ...(spec.userId ? { userId: spec.userId } : {}),
          ...(spec.lastCheckInDaysAgo !== null
            ? { lastCheckInAt: daysAgo(spec.lastCheckInDaysAgo) }
            : {}),
        },
        select: { id: true },
      });
      memberByCode.set(spec.code, updated);
    } else {
      const created = await prisma.member.create({
        data: {
          userId: spec.userId,
          memberCode: spec.code,
          qrToken: `QR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
          fullName: spec.fullName,
          phone: spec.phone,
          email: spec.email,
          address: spec.address,
          trainerId: spec.trainerId,
          status: spec.status,
          joiningDate: daysAgo(spec.joinDaysAgo),
          ...(spec.lastCheckInDaysAgo !== null
            ? { lastCheckInAt: daysAgo(spec.lastCheckInDaysAgo) }
            : {}),
        },
        select: { id: true },
      });
      memberByCode.set(spec.code, created);
    }
  }

  const rafiul = memberByCode.get('RG-2026-1001')!;
  const tanvir = memberByCode.get('RG-2026-1002')!;
  const sadia = memberByCode.get('RG-2026-1003')!;
  const naimur = memberByCode.get('RG-2026-1004')!;
  const farhana = memberByCode.get('RG-2026-1005')!;
  const shafiq = memberByCode.get('RG-2026-1006')!;
  const rakib = memberByCode.get('RG-2026-1007')!;
  const tasnim = memberByCode.get('RG-2026-1008')!;
  const mehedi = memberByCode.get('RG-2026-1009')!;
  const nusrat = memberByCode.get('RG-2026-1010')!;
  const arif = memberByCode.get('RG-2026-1011')!;
  const laboni = memberByCode.get('RG-2026-1012')!;
  const sajid = memberByCode.get('RG-2026-1013')!;
  const fariha = memberByCode.get('RG-2026-1014')!;
  const zahin = memberByCode.get('RG-2026-1015')!;
  const ruma = memberByCode.get('RG-2026-1016')!;

  // 5. Memberships
  const ensureMembership = async (
    memberId: string,
    plan: typeof basicPlan,
    start: Date,
    expiry: Date,
    status: MembershipStatus,
    paid: boolean
  ) => {
    const existing = await prisma.membership.findFirst({ where: { memberId } });
    if (existing) return existing;
    return prisma.membership.create({
      data: {
        memberId,
        planId: plan.id,
        startDate: start,
        expiryDate: expiry,
        priceSnapshot: plan.price,
        amountPaid: paid ? plan.price : new Prisma.Decimal('0.00'),
        status,
      },
    });
  };

  const rafiulMembership = await ensureMembership(
    rafiul.id,
    standardPlan,
    daysAgo(45),
    daysAhead(45),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    tanvir.id,
    basicPlan,
    daysAgo(25),
    daysAhead(5),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    sadia.id,
    standardPlan,
    daysAgo(60),
    daysAhead(30),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    naimur.id,
    basicPlan,
    new Date(),
    daysAhead(30),
    MembershipStatus.PENDING,
    false
  );
  await ensureMembership(
    farhana.id,
    proPlan,
    daysAgo(70),
    daysAhead(110),
    MembershipStatus.ACTIVE,
    true
  );
  const shafiqMembership = await ensureMembership(
    shafiq.id,
    basicPlan,
    daysAgo(20),
    daysAhead(10),
    MembershipStatus.ACTIVE,
    true
  );
  const rakibMembership = await ensureMembership(
    rakib.id,
    vipPlan,
    daysAgo(120),
    daysAhead(245),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    tasnim.id,
    standardPlan,
    new Date(),
    daysAhead(90),
    MembershipStatus.PENDING,
    false
  );
  await ensureMembership(
    mehedi.id,
    vipPlan,
    daysAgo(110),
    daysAhead(255),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    nusrat.id,
    proPlan,
    daysAgo(85),
    daysAhead(95),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    arif.id,
    standardPlan,
    daysAgo(62),
    daysAhead(28),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    laboni.id,
    basicPlan,
    daysAgo(18),
    daysAhead(12),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    sajid.id,
    basicPlan,
    daysAgo(42),
    daysAgo(12),
    MembershipStatus.EXPIRED,
    true
  );
  await ensureMembership(
    fariha.id,
    standardPlan,
    daysAgo(87),
    daysAhead(3),
    MembershipStatus.ACTIVE,
    true
  );
  await ensureMembership(
    zahin.id,
    proPlan,
    new Date(),
    daysAhead(180),
    MembershipStatus.PENDING,
    false
  );
  await ensureMembership(
    ruma.id,
    basicPlan,
    daysAgo(15),
    daysAhead(15),
    MembershipStatus.ACTIVE,
    true
  );

  // 6. Rich 6-Month Payments (confirmed + pending + rejected)
  const paymentSeed = [
    // 5 months ago
    {
      trxId: 'TRX-2607-1001',
      receipt: 'RCP-2026-100011',
      memberId: mehedi.id,
      method: PaymentMethod.BKASH,
      amount: 16500,
      monthsAgo: 5,
      day: 8,
    },
    {
      trxId: 'TRX-2607-1002',
      receipt: 'RCP-2026-100012',
      memberId: ruma.id,
      method: PaymentMethod.CASH,
      amount: 9500,
      monthsAgo: 5,
      day: 21,
    },
    // 4 months ago
    {
      trxId: 'TRX-2608-1001',
      receipt: 'RCP-2026-100001',
      memberId: rafiul.id,
      method: PaymentMethod.BKASH,
      amount: 18500,
      monthsAgo: 4,
      day: 12,
    },
    {
      trxId: 'TRX-2608-1002',
      receipt: 'RCP-2026-100013',
      memberId: arif.id,
      method: PaymentMethod.NAGAD,
      amount: 11200,
      monthsAgo: 4,
      day: 24,
    },
    // 3 months ago
    {
      trxId: 'TRX-2609-1002',
      receipt: 'RCP-2026-100002',
      memberId: rakib.id,
      method: PaymentMethod.CASH,
      amount: 24000,
      monthsAgo: 3,
      day: 10,
    },
    {
      trxId: 'TRX-2609-1003',
      receipt: 'RCP-2026-100014',
      memberId: nusrat.id,
      method: PaymentMethod.BKASH,
      amount: 13800,
      monthsAgo: 3,
      day: 19,
    },
    // 2 months ago
    {
      trxId: 'TRX-2610-1003',
      receipt: 'RCP-2026-100003',
      memberId: farhana.id,
      method: PaymentMethod.NAGAD,
      amount: 19500,
      monthsAgo: 2,
      day: 6,
    },
    {
      trxId: 'TRX-2610-1004',
      receipt: 'RCP-2026-100015',
      memberId: laboni.id,
      method: PaymentMethod.CASH,
      amount: 14000,
      monthsAgo: 2,
      day: 18,
    },
    // 1 month ago
    {
      trxId: 'TRX-2611-1004',
      receipt: 'RCP-2026-100004',
      memberId: sadia.id,
      method: PaymentMethod.BKASH,
      amount: 28000,
      monthsAgo: 1,
      day: 9,
    },
    {
      trxId: 'TRX-2611-1005',
      receipt: 'RCP-2026-100016',
      memberId: fariha.id,
      method: PaymentMethod.NAGAD,
      amount: 12500,
      monthsAgo: 1,
      day: 22,
    },
    // Current month
    {
      trxId: 'TRX-2612-1005',
      receipt: 'RCP-2026-100005',
      memberId: tanvir.id,
      method: PaymentMethod.BKASH,
      amount: 14500,
      monthsAgo: 0,
      day: 5,
    },
    {
      trxId: 'TRX-2612-1006',
      receipt: 'RCP-2026-100006',
      memberId: shafiq.id,
      method: PaymentMethod.NAGAD,
      amount: 9000,
      monthsAgo: 0,
      day: 11,
    },
    {
      trxId: 'TRX-2612-1007',
      receipt: 'RCP-2026-100007',
      memberId: farhana.id,
      method: PaymentMethod.CASH,
      amount: 6500,
      monthsAgo: 0,
      day: 16,
    },
    {
      trxId: 'TRX-2612-1008',
      receipt: 'RCP-2026-100017',
      memberId: mehedi.id,
      method: PaymentMethod.BKASH,
      amount: 9000,
      monthsAgo: 0,
      day: 20,
    },
    {
      trxId: 'TRX-2612-1009',
      receipt: 'RCP-2026-100018',
      memberId: arif.id,
      method: PaymentMethod.CASH,
      amount: 5400,
      monthsAgo: 0,
      day: 24,
    },
  ];

  for (const p of paymentSeed) {
    const exists = await prisma.payment.findUnique({ where: { trxId: p.trxId } });
    if (!exists) {
      await prisma.payment.create({
        data: {
          memberId: p.memberId,
          paymentMethod: p.method,
          senderNumber: p.method === PaymentMethod.CASH ? null : '01700000099',
          receiverNumber: p.method === PaymentMethod.CASH ? null : '01711111111',
          amount: new Prisma.Decimal(p.amount.toFixed(2)),
          trxId: p.trxId,
          receiptNumber: p.receipt,
          submittedBy: PaymentSubmittedBy.MEMBER,
          verificationStatus: VerificationStatus.CONFIRMED,
          verifiedById: existingOwner.id,
          verifiedAt: monthDateOnly(p.monthsAgo, p.day),
        },
      });
    }
  }

  // Pending verification payments
  const pendingSeed = [
    {
      trxId: 'BKASH-8K4920X',
      memberId: naimur.id,
      method: PaymentMethod.BKASH,
      sender: '01700000014',
      amount: 1000,
    },
    {
      trxId: 'NAGAD-5M1182P',
      memberId: tasnim.id,
      method: PaymentMethod.NAGAD,
      sender: '01700000018',
      amount: 2700,
    },
    {
      trxId: 'BKASH-3R7710Q',
      memberId: zahin.id,
      method: PaymentMethod.BKASH,
      sender: '01700000027',
      amount: 5000,
    },
    {
      trxId: 'NAGAD-9W2044K',
      memberId: sajid.id,
      method: PaymentMethod.NAGAD,
      sender: '01700000025',
      amount: 1000,
    },
  ];
  for (const p of pendingSeed) {
    const exists = await prisma.payment.findUnique({ where: { trxId: p.trxId } });
    if (!exists) {
      await prisma.payment.create({
        data: {
          memberId: p.memberId,
          paymentMethod: p.method,
          senderNumber: p.sender,
          receiverNumber: p.method === PaymentMethod.BKASH ? '01711111111' : '01811111111',
          amount: new Prisma.Decimal(p.amount.toFixed(2)),
          trxId: p.trxId,
          submittedBy: PaymentSubmittedBy.MEMBER,
          verificationStatus: VerificationStatus.PENDING_VERIFICATION,
        },
      });
    }
  }

  // Rejected payment sample
  if (!(await prisma.payment.findUnique({ where: { trxId: 'BKASH-0X1122Z' } }))) {
    await prisma.payment.create({
      data: {
        memberId: sajid.id,
        paymentMethod: PaymentMethod.BKASH,
        senderNumber: '01700000025',
        receiverNumber: '01711111111',
        amount: new Prisma.Decimal('1000.00'),
        trxId: 'BKASH-0X1122Z',
        submittedBy: PaymentSubmittedBy.MEMBER,
        verificationStatus: VerificationStatus.REJECTED,
        rejectionReason: 'Transaction ID did not match our bKash statement.',
        verifiedById: existingOwner.id,
        verifiedAt: daysAgo(4),
      },
    });
  }

  // 7. Attendance Logs across last 10 days
  const activeAttendees = [rafiul, tanvir, farhana, rakib, mehedi, nusrat, arif, laboni, fariha];
  for (let offset = -9; offset <= 0; offset++) {
    const dayDate = dateOnly(offset);
    const existingCount = await prisma.attendanceLog.count({ where: { checkInDate: dayDate } });
    if (existingCount > 0) continue;

    if (offset === 0) {
      const now = new Date();
      await prisma.attendanceLog.createMany({
        data: [
          {
            memberId: rafiul.id,
            checkInDate: dayDate,
            checkInAt: new Date(now.getTime() - 95 * 60000),
            checkOutAt: null,
            method: AttendanceMethod.QR,
            recordedById: managerUser.id,
          },
          {
            memberId: farhana.id,
            checkInDate: dayDate,
            checkInAt: new Date(now.getTime() - 140 * 60000),
            checkOutAt: new Date(now.getTime() - 55 * 60000),
            method: AttendanceMethod.QR,
            recordedById: managerUser.id,
          },
          {
            memberId: rakib.id,
            checkInDate: dayDate,
            checkInAt: new Date(now.getTime() - 60 * 60000),
            checkOutAt: null,
            method: AttendanceMethod.MANUAL,
            recordedById: managerUser.id,
          },
          {
            memberId: mehedi.id,
            checkInDate: dayDate,
            checkInAt: new Date(now.getTime() - 110 * 60000),
            checkOutAt: new Date(now.getTime() - 30 * 60000),
            method: AttendanceMethod.QR,
            recordedById: managerUser.id,
          },
          {
            memberId: arif.id,
            checkInDate: dayDate,
            checkInAt: new Date(now.getTime() - 45 * 60000),
            checkOutAt: null,
            method: AttendanceMethod.QR,
            recordedById: managerUser.id,
          },
        ],
      });
    } else {
      const rows = activeAttendees
        .filter((_, idx) => (idx + Math.abs(offset)) % 2 === 0)
        .map((m, idx) => ({
          memberId: m.id,
          checkInDate: dayDate,
          checkInAt: atTimeOnOffset(offset, 2 + (idx % 4), 10),
          checkOutAt: atTimeOnOffset(offset, 3 + (idx % 4), 25),
          method: idx % 3 === 0 ? AttendanceMethod.MANUAL : AttendanceMethod.QR,
          recordedById: managerUser.id,
        }));
      if (rows.length > 0) {
        await prisma.attendanceLog.createMany({ data: rows });
      }
    }
  }

  // 8. Workout Plans (4 plans) & Assignments + Logs
  const findOrCreateWorkout = async (
    title: string,
    goal: string,
    difficulty: string,
    description: string,
    createdByTrainerId: string,
    days: Prisma.InputJsonValue
  ) => {
    const existing = await prisma.workoutPlan.findFirst({ where: { title } });
    if (existing) return existing;
    return prisma.workoutPlan.create({
      data: {
        title,
        goal,
        difficulty,
        description,
        days,
        createdByTrainerId,
        isActive: true,
      },
    });
  };

  const w1 = await findOrCreateWorkout(
    'Beginner Full Body 3-Day',
    'Muscle Gain',
    'Beginner',
    'Warm up 5-10 min before each session. Rest 60-90 sec between sets.',
    trainer.id,
    [
      {
        day: 'Day 1',
        focus: 'Full Body A',
        exercises: [
          { name: 'Goblet Squat', sets: '3', reps: '10-12' },
          { name: 'Dumbbell Bench Press', sets: '3', reps: '10-12' },
          { name: 'Lat Pulldown', sets: '3', reps: '12' },
          { name: 'Plank', sets: '3', reps: '40 sec' },
        ],
      },
      {
        day: 'Day 2',
        focus: 'Full Body B',
        exercises: [
          { name: 'Leg Press', sets: '3', reps: '12' },
          { name: 'Seated Cable Row', sets: '3', reps: '10-12' },
          { name: 'Dumbbell Shoulder Press', sets: '3', reps: '10' },
          { name: 'Bicep Curl', sets: '3', reps: '12' },
        ],
      },
      {
        day: 'Day 3',
        focus: 'Full Body C',
        exercises: [
          { name: 'Romanian Deadlift', sets: '3', reps: '10' },
          { name: 'Incline Dumbbell Press', sets: '3', reps: '10-12' },
          { name: 'Face Pull', sets: '3', reps: '15' },
        ],
      },
    ]
  );

  const w2 = await findOrCreateWorkout(
    'Push Pull Legs Hypertrophy',
    'Muscle Gain',
    'Intermediate',
    'Focus on progressive overload each week with controlled tempo.',
    trainer.id,
    [
      {
        day: 'Day 1',
        focus: 'Push (Chest, Shoulders, Triceps)',
        exercises: [
          { name: 'Barbell Bench Press', sets: '4', reps: '8-10' },
          { name: 'Incline Dumbbell Press', sets: '3', reps: '10-12' },
          { name: 'Lateral Raise', sets: '4', reps: '15' },
          { name: 'Tricep Rope Pushdown', sets: '3', reps: '12' },
        ],
      },
      {
        day: 'Day 2',
        focus: 'Pull (Back, Biceps)',
        exercises: [
          { name: 'Lat Pulldown', sets: '4', reps: '10' },
          { name: 'Barbell Row', sets: '4', reps: '8-10' },
          { name: 'Hammer Curl', sets: '3', reps: '12' },
        ],
      },
      {
        day: 'Day 3',
        focus: 'Legs',
        exercises: [
          { name: 'Barbell Back Squat', sets: '4', reps: '8-10' },
          { name: 'Romanian Deadlift', sets: '3', reps: '10' },
          { name: 'Standing Calf Raise', sets: '4', reps: '15' },
        ],
      },
    ]
  );

  const w3 = await findOrCreateWorkout(
    'Fat Loss & Conditioning 4-Day',
    'Fat Loss',
    'Beginner',
    'Strength + HIIT mix designed for steady fat burn and stamina.',
    trainer2.id,
    [
      {
        day: 'Day 1',
        focus: 'Upper Body + HIIT',
        exercises: [
          { name: 'Push-Ups', sets: '3', reps: '12-15' },
          { name: 'Dumbbell Row', sets: '3', reps: '12' },
          { name: 'Treadmill Intervals', sets: '5', reps: '1 min fast / 1 min walk' },
        ],
      },
      {
        day: 'Day 2',
        focus: 'Lower Body + Core',
        exercises: [
          { name: 'Bodyweight Squat', sets: '3', reps: '15' },
          { name: 'Walking Lunges', sets: '3', reps: '12 each leg' },
          { name: 'Mountain Climbers', sets: '3', reps: '30 sec' },
        ],
      },
    ]
  );

  const w4 = await findOrCreateWorkout(
    'Functional Strength & Core',
    'General Fitness',
    'Intermediate',
    'Athletic movement patterns, kettlebell conditioning, and core stability.',
    trainer3.id,
    [
      {
        day: 'Day 1',
        focus: 'Total Body Power',
        exercises: [
          { name: 'Kettlebell Swing', sets: '4', reps: '15' },
          { name: 'Box Jump', sets: '3', reps: '10' },
          { name: 'Farmers Walk', sets: '3', reps: '30m' },
        ],
      },
      {
        day: 'Day 2',
        focus: 'Core & Mobility',
        exercises: [
          { name: 'Dead Bug', sets: '3', reps: '12' },
          { name: 'Side Plank', sets: '3', reps: '35 sec/side' },
          { name: 'Hip Flexor Stretch', sets: '2', reps: '45 sec/side' },
        ],
      },
    ]
  );

  const assignWorkoutIfNone = async (
    memberId: string,
    workoutPlanId: string,
    assignedByTrainerId: string,
    notes: string
  ) => {
    const count = await prisma.memberWorkoutPlan.count({ where: { memberId, isActive: true } });
    if (count > 0) return;
    await prisma.memberWorkoutPlan.create({
      data: { memberId, workoutPlanId, assignedByTrainerId, notes, isActive: true },
    });
  };

  await assignWorkoutIfNone(
    rafiul.id,
    w1.id,
    trainer.id,
    'Focus on controlled form this week. Increase weight by 2.5 kg when 12 reps feel easy.'
  );
  await assignWorkoutIfNone(
    tanvir.id,
    w1.id,
    trainer.id,
    'Start light on squats and prioritize depth.'
  );
  await assignWorkoutIfNone(
    mehedi.id,
    w2.id,
    trainer.id,
    'Track working sets carefully for progressive overload.'
  );
  await assignWorkoutIfNone(
    farhana.id,
    w3.id,
    trainer2.id,
    'Keep rest intervals under 60 seconds during HIIT.'
  );
  await assignWorkoutIfNone(
    nusrat.id,
    w3.id,
    trainer2.id,
    'Pair sessions with 20 min brisk incline walk.'
  );
  await assignWorkoutIfNone(
    arif.id,
    w4.id,
    trainer3.id,
    'Focus on explosive hip hinge on kettlebell swings.'
  );

  // Additional Workout Logs for Rafiul across past 7 days
  const rafiulLogCount = await prisma.workoutLog.count({ where: { memberId: rafiul.id } });
  if (rafiulLogCount < 6) {
    const logsToAdd = [
      {
        memberId: rafiul.id,
        planId: w1.id,
        logDate: dateOnly(0),
        dayLabel: 'Day 1',
        exerciseName: 'Goblet Squat',
        setsDone: 3,
        repsDone: '12,12,10',
        weightKg: new Prisma.Decimal('20.00'),
        completed: true,
      },
      {
        memberId: rafiul.id,
        planId: w1.id,
        logDate: dateOnly(0),
        dayLabel: 'Day 1',
        exerciseName: 'Dumbbell Bench Press',
        setsDone: 3,
        repsDone: '10,10,9',
        weightKg: new Prisma.Decimal('15.00'),
        completed: true,
      },
      {
        memberId: rafiul.id,
        planId: w1.id,
        logDate: dateOnly(-1),
        dayLabel: 'Day 3',
        exerciseName: 'Romanian Deadlift',
        setsDone: 3,
        repsDone: '10,10,10',
        weightKg: new Prisma.Decimal('40.00'),
        completed: true,
      },
      {
        memberId: rafiul.id,
        planId: w1.id,
        logDate: dateOnly(-2),
        dayLabel: 'Day 2',
        exerciseName: 'Leg Press',
        setsDone: 3,
        repsDone: '12,12,12',
        weightKg: new Prisma.Decimal('80.00'),
        completed: true,
      },
      {
        memberId: rafiul.id,
        planId: w1.id,
        logDate: dateOnly(-4),
        dayLabel: 'Day 1',
        exerciseName: 'Lat Pulldown',
        setsDone: 3,
        repsDone: '12,11,10',
        weightKg: new Prisma.Decimal('35.00'),
        completed: true,
      },
      {
        memberId: rafiul.id,
        planId: w1.id,
        logDate: dateOnly(-6),
        dayLabel: 'Day 2',
        exerciseName: 'Seated Cable Row',
        setsDone: 3,
        repsDone: '12,12,10',
        weightKg: new Prisma.Decimal('32.50'),
        completed: true,
      },
    ];
    for (const log of logsToAdd) {
      await prisma.workoutLog.upsert({
        where: {
          memberId_logDate_dayLabel_exerciseName: {
            memberId: log.memberId,
            logDate: log.logDate,
            dayLabel: log.dayLabel,
            exerciseName: log.exerciseName,
          },
        },
        update: {},
        create: log,
      });
    }
  }

  // 9. Diet Plans (4 plans) & Assignments
  const findOrCreateDiet = async (
    title: string,
    goal: string,
    dailyCalories: number,
    waterLiters: string,
    description: string,
    createdByTrainerId: string,
    meals: Prisma.InputJsonValue
  ) => {
    const existing = await prisma.dietPlan.findFirst({ where: { title } });
    if (existing) return existing;
    return prisma.dietPlan.create({
      data: {
        title,
        goal,
        dailyCalories,
        waterLiters: new Prisma.Decimal(waterLiters),
        description,
        meals,
        createdByTrainerId,
        isActive: true,
      },
    });
  };

  const d1 = await findOrCreateDiet(
    'Muscle Gain 2400 kcal',
    'Muscle Gain',
    2400,
    '3.5',
    'High-protein balanced Bangladeshi meal schedule.',
    trainer.id,
    [
      {
        timeLabel: 'Breakfast',
        items: '3 boiled eggs, 2 brown bread / oats, 1 banana',
        calories: 500,
      },
      {
        timeLabel: 'Lunch',
        items: '2 cups rice, 150g chicken breast, dal & mixed vegetables',
        calories: 750,
      },
      {
        timeLabel: 'Pre-Workout',
        items: 'Black coffee, 1 banana & peanut butter toast',
        calories: 300,
      },
      {
        timeLabel: 'Post-Workout',
        items: '1 scoop whey protein or 3 egg whites + dates',
        calories: 250,
      },
      {
        timeLabel: 'Dinner',
        items: '2 roti / 1 cup rice, 150g fish or chicken, salad',
        calories: 600,
      },
    ]
  );

  const d2 = await findOrCreateDiet(
    'Fat Loss 1800 kcal',
    'Fat Loss',
    1800,
    '3.0',
    'Calorie deficit high-fiber meal plan for steady fat loss.',
    trainer.id,
    [
      {
        timeLabel: 'Breakfast',
        items: '2 boiled eggs, oats with chia seeds, green tea',
        calories: 350,
      },
      { timeLabel: 'Lunch', items: '1 cup brown rice, 150g grilled chicken, salad', calories: 550 },
      { timeLabel: 'Snack', items: '1 apple & 15 almonds', calories: 250 },
      {
        timeLabel: 'Dinner',
        items: '2 roti, grilled fish / vegetable soup & salad',
        calories: 650,
      },
    ]
  );

  await findOrCreateDiet(
    'Lean Maintenance 2100 kcal',
    'Maintenance',
    2100,
    '3.0',
    'Balanced macros to maintain strength and body composition.',
    trainer3.id,
    [
      { timeLabel: 'Breakfast', items: '2 eggs omelette, 2 roti, fruit bowl', calories: 450 },
      { timeLabel: 'Lunch', items: '1.5 cups rice, fish curry, leafy greens & dal', calories: 650 },
      { timeLabel: 'Snack', items: 'Greek yogurt with nuts & honey', calories: 350 },
      { timeLabel: 'Dinner', items: 'Grilled chicken wrap with mixed salad', calories: 650 },
    ]
  );

  await findOrCreateDiet(
    'High Protein Vegetarian 2000 kcal',
    'Fat Loss',
    2000,
    '3.2',
    'Plant-forward protein sources including paneer, lentils, and soy.',
    trainer2.id,
    [
      { timeLabel: 'Breakfast', items: 'Oats with milk, peanut butter & banana', calories: 450 },
      {
        timeLabel: 'Lunch',
        items: '1.5 cups rice, chana dal, paneer bhurji & salad',
        calories: 650,
      },
      { timeLabel: 'Snack', items: 'Roasted chickpeas & green tea', calories: 300 },
      { timeLabel: 'Dinner', items: '2 roti, soy chunk curry & cucumber salad', calories: 600 },
    ]
  );

  const assignDietIfNone = async (
    memberId: string,
    dietPlanId: string,
    assignedByTrainerId: string,
    notes: string
  ) => {
    const count = await prisma.memberDietPlan.count({ where: { memberId, isActive: true } });
    if (count > 0) return;
    await prisma.memberDietPlan.create({
      data: { memberId, dietPlanId, assignedByTrainerId, notes, isActive: true },
    });
  };

  await assignDietIfNone(
    rafiul.id,
    d1.id,
    trainer.id,
    'Drink at least 3.5L water daily and avoid sugary drinks.'
  );
  await assignDietIfNone(mehedi.id, d1.id, trainer.id, 'Add 1 extra banana on heavy leg days.');
  await assignDietIfNone(
    farhana.id,
    d2.id,
    trainer2.id,
    'Keep dinner light at least 2 hours before sleep.'
  );
  await assignDietIfNone(tanvir.id, d1.id, trainer.id, 'Prioritize hitting daily protein target.');

  // 10. Rich PT Training Sessions (yesterday, today, next 3 days, earlier this month)
  const sessionSpecs = [
    // Today
    {
      offset: 0,
      trainerId: trainer.id,
      memberId: rafiul.id,
      start: '07:00',
      end: '08:00',
      status: SessionStatus.COMPLETED,
      notes: 'Chest & back progress check',
    },
    {
      offset: 0,
      trainerId: trainer.id,
      memberId: tanvir.id,
      start: '09:00',
      end: '10:00',
      status: SessionStatus.CONFIRMED,
      notes: 'Strength assessment',
    },
    {
      offset: 0,
      trainerId: trainer2.id,
      memberId: farhana.id,
      start: '17:00',
      end: '18:00',
      status: SessionStatus.PENDING,
      notes: 'Mobility & HIIT session',
    },
    {
      offset: 0,
      trainerId: trainer3.id,
      memberId: arif.id,
      start: '18:00',
      end: '19:00',
      status: SessionStatus.CONFIRMED,
      notes: 'Kettlebell & core circuit',
    },
    // Yesterday & earlier
    {
      offset: -1,
      trainerId: trainer.id,
      memberId: mehedi.id,
      start: '08:00',
      end: '09:00',
      status: SessionStatus.COMPLETED,
      notes: 'Bench press technique review',
    },
    {
      offset: -2,
      trainerId: trainer2.id,
      memberId: nusrat.id,
      start: '18:00',
      end: '19:00',
      status: SessionStatus.COMPLETED,
      notes: 'Lower body conditioning',
    },
    {
      offset: -3,
      trainerId: trainer.id,
      memberId: rakib.id,
      start: '07:00',
      end: '08:00',
      status: SessionStatus.ABSENT,
      notes: 'Member did not arrive for morning slot',
    },
    {
      offset: -5,
      trainerId: trainer3.id,
      memberId: laboni.id,
      start: '09:00',
      end: '10:00',
      status: SessionStatus.CANCELLED,
      notes: 'Rescheduled due to rain',
    },
    // Upcoming
    {
      offset: 1,
      trainerId: trainer.id,
      memberId: rafiul.id,
      start: '08:00',
      end: '09:00',
      status: SessionStatus.CONFIRMED,
      notes: 'Shoulder & arm hypertrophy',
    },
    {
      offset: 2,
      trainerId: trainer2.id,
      memberId: fariha.id,
      start: '16:00',
      end: '17:00',
      status: SessionStatus.PENDING,
      notes: 'Renewal & goal check-in',
    },
  ];

  for (const s of sessionSpecs) {
    const sDate = dateOnly(s.offset);
    const exists = await prisma.trainingSession.findFirst({
      where: {
        trainerId: s.trainerId,
        memberId: s.memberId,
        sessionDate: sDate,
        startTime: s.start,
      },
    });
    if (!exists) {
      await prisma.trainingSession.create({
        data: {
          trainerId: s.trainerId,
          memberId: s.memberId,
          sessionDate: sDate,
          startTime: s.start,
          endTime: s.end,
          status: s.status,
          notes: s.notes,
        },
      });
    }
  }

  // 11. Multi-Month Gym Expenses (6 months, all categories)
  const expenseSeed = [
    {
      title: 'Monthly Gym Rent',
      category: ExpenseCategory.RENT,
      amount: 12000,
      monthsAgo: 5,
      day: 2,
      method: PaymentMethod.CASH,
    },
    {
      title: 'New Resistance Bands & Mats',
      category: ExpenseCategory.EQUIPMENT,
      amount: 4500,
      monthsAgo: 5,
      day: 14,
      method: PaymentMethod.BKASH,
    },
    {
      title: 'Monthly Gym Rent',
      category: ExpenseCategory.RENT,
      amount: 12000,
      monthsAgo: 4,
      day: 2,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Cleaning & Drinking Water',
      category: ExpenseCategory.OTHER,
      amount: 1500,
      monthsAgo: 4,
      day: 18,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Electricity & AC Bill',
      category: ExpenseCategory.UTILITY,
      amount: 3500,
      monthsAgo: 3,
      day: 10,
      method: PaymentMethod.BKASH,
    },
    {
      title: 'Staff Salary',
      category: ExpenseCategory.SALARY,
      amount: 11000,
      monthsAgo: 3,
      day: 28,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Monthly Gym Rent',
      category: ExpenseCategory.RENT,
      amount: 12000,
      monthsAgo: 2,
      day: 2,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Equipment Servicing',
      category: ExpenseCategory.MAINTENANCE,
      amount: 2500,
      monthsAgo: 2,
      day: 15,
      method: PaymentMethod.NAGAD,
    },
    {
      title: 'Monthly Gym Rent',
      category: ExpenseCategory.RENT,
      amount: 12000,
      monthsAgo: 1,
      day: 2,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Electricity & AC Bill',
      category: ExpenseCategory.UTILITY,
      amount: 4200,
      monthsAgo: 1,
      day: 12,
      method: PaymentMethod.BKASH,
    },
    {
      title: 'Staff Salary',
      category: ExpenseCategory.SALARY,
      amount: 11500,
      monthsAgo: 1,
      day: 28,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Social Media Boost',
      category: ExpenseCategory.MARKETING,
      amount: 1800,
      monthsAgo: 0,
      day: 6,
      method: PaymentMethod.BKASH,
    },
    {
      title: 'Dumbbell Rack Maintenance',
      category: ExpenseCategory.MAINTENANCE,
      amount: 1200,
      monthsAgo: 0,
      day: 14,
      method: PaymentMethod.CASH,
    },
    {
      title: 'Electricity & AC Bill',
      category: ExpenseCategory.UTILITY,
      amount: 3900,
      monthsAgo: 0,
      day: 19,
      method: PaymentMethod.NAGAD,
    },
    {
      title: 'Kettlebell Set Purchase',
      category: ExpenseCategory.EQUIPMENT,
      amount: 6200,
      monthsAgo: 0,
      day: 23,
      method: PaymentMethod.BKASH,
    },
  ];

  for (const e of expenseSeed) {
    const expDate = monthDateOnly(e.monthsAgo, e.day);
    const exists = await prisma.expense.findFirst({
      where: { title: e.title, expenseDate: expDate },
    });
    if (!exists) {
      await prisma.expense.create({
        data: {
          title: e.title,
          category: e.category,
          amount: new Prisma.Decimal(e.amount.toFixed(2)),
          paymentMethod: e.method,
          expenseDate: expDate,
          recordedById: existingOwner.id,
        },
      });
    }
  }

  // 12. Announcements (5 clean notices)
  const announcementSeed = [
    {
      title: 'Weekly Off & Holiday Schedule',
      message:
        'Repz Gym remains open Saturday to Thursday from 6:00 AM to 11:00 PM. Friday morning hours are 7:00 AM to 11:00 AM.',
      priority: AnnouncementPriority.IMPORTANT,
      isPinned: true,
      showOnOverview: true,
      createdById: existingOwner.id,
    },
    {
      title: '30-Day Transformation Challenge',
      message:
        'Join our upcoming 30-day body transformation challenge. Register with your assigned trainer before next Sunday!',
      priority: AnnouncementPriority.EVENT,
      isPinned: false,
      showOnOverview: false,
      createdById: existingOwner.id,
    },
    {
      title: 'New Cable Crossover Machine Installed',
      message:
        'Our brand new dual-pulley cable station is now ready for use in the strength zone. Please re-rack attachments after use.',
      priority: AnnouncementPriority.INFO,
      isPinned: false,
      showOnOverview: false,
      createdById: managerUser.id,
    },
    {
      title: 'Morning Mobility & Yoga Batch',
      message:
        'Free guided stretching and mobility sessions now run every Saturday and Tuesday at 7:00 AM with Coach Kamrul.',
      priority: AnnouncementPriority.INFO,
      isPinned: false,
      showOnOverview: false,
      createdById: trainer2User.id,
    },
    {
      title: 'Winter Hydration Reminder',
      message:
        'Even in cooler weather, aim for at least 3L of water daily and warm up properly for 8-10 minutes before heavy lifting.',
      priority: AnnouncementPriority.IMPORTANT,
      isPinned: false,
      showOnOverview: true,
      createdById: managerUser.id,
    },
  ];

  for (const a of announcementSeed) {
    const exists = await prisma.announcement.findFirst({ where: { title: a.title } });
    if (!exists) {
      await prisma.announcement.create({
        data: {
          title: a.title,
          message: a.message,
          priority: a.priority,
          isPinned: a.isPinned,
          showOnOverview: a.showOnOverview,
          isActive: true,
          createdById: a.createdById,
        },
      });
    }
  }

  // 13. Freeze Requests (PENDING + APPROVED + REJECTED)
  if (
    rafiulMembership &&
    (await prisma.membershipFreezeRequest.count({ where: { memberId: rafiul.id } })) === 0
  ) {
    await prisma.membershipFreezeRequest.create({
      data: {
        memberId: rafiul.id,
        membershipId: rafiulMembership.id,
        startDate: dateOnly(7),
        endDate: dateOnly(15),
        daysCount: 9,
        reason:
          'I will be traveling outside Dhaka for my university final exams and family program from next week. Requesting a 9-day membership freeze so my remaining active days are preserved safely.',
        status: FreezeStatus.PENDING,
      },
    });
  }

  if (
    rakibMembership &&
    (await prisma.membershipFreezeRequest.count({ where: { memberId: rakib.id } })) === 0
  ) {
    await prisma.membershipFreezeRequest.create({
      data: {
        memberId: rakib.id,
        membershipId: rakibMembership.id,
        startDate: dateOnly(-20),
        endDate: dateOnly(-11),
        daysCount: 10,
        reason: 'Recovering from a minor ankle sprain advised by physiotherapist.',
        status: FreezeStatus.APPROVED,
        adminNote: 'Approved for 10 days. Membership expiry extended automatically.',
        reviewedById: existingOwner.id,
        reviewedAt: daysAgo(21),
      },
    });
  }

  if (
    shafiqMembership &&
    (await prisma.membershipFreezeRequest.count({ where: { memberId: shafiq.id } })) === 0
  ) {
    await prisma.membershipFreezeRequest.create({
      data: {
        memberId: shafiq.id,
        membershipId: shafiqMembership.id,
        startDate: dateOnly(-5),
        endDate: dateOnly(0),
        daysCount: 6,
        reason: 'Going out of town for a short work trip.',
        status: FreezeStatus.REJECTED,
        adminNote: 'Minimum freeze duration is 7 days as per gym policy.',
        reviewedById: managerUser.id,
        reviewedAt: daysAgo(6),
      },
    });
  }

  // 14. Body Progress (Rafiul + Tanvir + Farhana)
  if ((await prisma.bodyProgress.count({ where: { memberId: rafiul.id } })) === 0) {
    const entries = [
      { offset: -35, w: 78.0, bf: 20.5, waist: 88, chest: 96, arm: 34, note: 'Starting weight' },
      {
        offset: -28,
        w: 77.2,
        bf: 20.0,
        waist: 87,
        chest: 96.5,
        arm: 34.2,
        note: 'Feeling energetic',
      },
      {
        offset: -21,
        w: 76.5,
        bf: 19.4,
        waist: 86,
        chest: 97,
        arm: 34.5,
        note: 'Consistent workouts',
      },
      {
        offset: -14,
        w: 75.8,
        bf: 18.8,
        waist: 85,
        chest: 97.5,
        arm: 34.8,
        note: 'Strength going up',
      },
      { offset: -7, w: 75.0, bf: 18.2, waist: 84, chest: 98, arm: 35.0, note: 'Diet on track' },
      { offset: 0, w: 74.2, bf: 17.6, waist: 83, chest: 98.5, arm: 35.2, note: 'Morning weigh-in' },
    ];
    for (const e of entries) {
      const h = 175;
      const bmi = Math.round((e.w / ((h / 100) * (h / 100))) * 10) / 10;
      await prisma.bodyProgress.create({
        data: {
          memberId: rafiul.id,
          recordedAt: dateOnly(e.offset),
          weightKg: new Prisma.Decimal(e.w.toFixed(2)),
          heightCm: new Prisma.Decimal(h.toFixed(2)),
          bmi: new Prisma.Decimal(bmi.toFixed(1)),
          bodyFatPct: new Prisma.Decimal(e.bf.toFixed(1)),
          chestCm: new Prisma.Decimal(e.chest.toFixed(2)),
          waistCm: new Prisma.Decimal(e.waist.toFixed(2)),
          armCm: new Prisma.Decimal(e.arm.toFixed(2)),
          note: e.note,
        },
      });
    }
  }

  if ((await prisma.bodyProgress.count({ where: { memberId: tanvir.id } })) === 0) {
    const entries = [
      { offset: -21, w: 82.0, h: 178, bf: 23.0, waist: 92, note: 'Initial check-in' },
      { offset: -10, w: 80.8, h: 178, bf: 22.1, waist: 90, note: 'Good progress' },
      { offset: -2, w: 79.9, h: 178, bf: 21.4, waist: 89, note: 'Cardio helping' },
    ];
    for (const e of entries) {
      const bmi = Math.round((e.w / ((e.h / 100) * (e.h / 100))) * 10) / 10;
      await prisma.bodyProgress.create({
        data: {
          memberId: tanvir.id,
          recordedAt: dateOnly(e.offset),
          weightKg: new Prisma.Decimal(e.w.toFixed(2)),
          heightCm: new Prisma.Decimal(e.h.toFixed(2)),
          bmi: new Prisma.Decimal(bmi.toFixed(1)),
          bodyFatPct: new Prisma.Decimal(e.bf.toFixed(1)),
          waistCm: new Prisma.Decimal(e.waist.toFixed(2)),
          note: e.note,
        },
      });
    }
  }

  if ((await prisma.bodyProgress.count({ where: { memberId: farhana.id } })) === 0) {
    const entries = [
      { offset: -28, w: 66.5, h: 162, bf: 28.0, waist: 78, note: 'Baseline' },
      { offset: -14, w: 65.2, h: 162, bf: 27.1, waist: 76, note: 'Staying consistent' },
      { offset: 0, w: 64.1, h: 162, bf: 26.2, waist: 75, note: 'Feeling stronger' },
    ];
    for (const e of entries) {
      const bmi = Math.round((e.w / ((e.h / 100) * (e.h / 100))) * 10) / 10;
      await prisma.bodyProgress.create({
        data: {
          memberId: farhana.id,
          recordedAt: dateOnly(e.offset),
          weightKg: new Prisma.Decimal(e.w.toFixed(2)),
          heightCm: new Prisma.Decimal(e.h.toFixed(2)),
          bmi: new Prisma.Decimal(bmi.toFixed(1)),
          bodyFatPct: new Prisma.Decimal(e.bf.toFixed(1)),
          waistCm: new Prisma.Decimal(e.waist.toFixed(2)),
          note: e.note,
        },
      });
    }
  }

  // 15. Member Personal Expenses for Rafiul (last 3 months, 10 items)
  const memberExpenseSeed = [
    {
      title: 'Whey Protein 2kg',
      category: MemberExpenseCategory.SUPPLEMENTS,
      amount: 3500,
      date: dateOnly(-8),
      note: 'Chocolate flavor',
    },
    {
      title: 'Eggs, Oats & Chicken Breast',
      category: MemberExpenseCategory.DIET_FOOD,
      amount: 1800,
      date: dateOnly(-4),
      note: 'Weekly meal prep',
    },
    {
      title: 'Lifting Straps & Gloves',
      category: MemberExpenseCategory.GEAR,
      amount: 650,
      date: dateOnly(-2),
      note: 'Mirpur sports shop',
    },
    {
      title: 'Gym Transport',
      category: MemberExpenseCategory.TRANSPORT,
      amount: 400,
      date: dateOnly(0),
      note: null,
    },
    {
      title: 'Creatine Monohydrate 300g',
      category: MemberExpenseCategory.SUPPLEMENTS,
      amount: 1600,
      date: monthDateOnly(1, 10),
      note: 'Unflavored',
    },
    {
      title: 'Chicken & Peanut Butter',
      category: MemberExpenseCategory.DIET_FOOD,
      amount: 2100,
      date: monthDateOnly(1, 18),
      note: 'Monthly diet essentials',
    },
    {
      title: 'Shaker Bottle & Towel',
      category: MemberExpenseCategory.GEAR,
      amount: 550,
      date: monthDateOnly(1, 22),
      note: null,
    },
    {
      title: 'Multivitamin Pack',
      category: MemberExpenseCategory.OTHER,
      amount: 700,
      date: monthDateOnly(2, 9),
      note: 'Pharmacy purchase',
    },
    {
      title: 'Gym Shoes',
      category: MemberExpenseCategory.GEAR,
      amount: 2800,
      date: monthDateOnly(2, 15),
      note: 'Flat-sole training shoes',
    },
    {
      title: 'Monthly Commute Pass',
      category: MemberExpenseCategory.TRANSPORT,
      amount: 900,
      date: monthDateOnly(2, 20),
      note: null,
    },
  ];

  for (const me of memberExpenseSeed) {
    const exists = await prisma.memberExpense.findFirst({
      where: { memberId: rafiul.id, title: me.title, expenseDate: me.date },
    });
    if (!exists) {
      await prisma.memberExpense.create({
        data: {
          memberId: rafiul.id,
          title: me.title,
          category: me.category,
          amount: new Prisma.Decimal(me.amount.toFixed(2)),
          expenseDate: me.date,
          note: me.note,
        },
      });
    }
  }

  console.log('[seed-demo] ✅ Comprehensive realistic Repz Gym data seeded successfully!');
}

if (require.main === module) {
  const { prisma, pool } = createSeedPrisma();
  seedDemo(prisma)
    .catch((err) => {
      console.error('[seed-demo] Failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
      await pool.end();
    });
}
