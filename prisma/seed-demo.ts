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

const DEMO_USERS = {
  manager: {
    fullName: 'Demo Manager',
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

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

function daysAhead(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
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

async function seedDemo(prisma: PrismaClient): Promise<void> {
  console.log('[seed-demo] Starting idempotent demo seed (existing OWNER untouched)...');

  // Existing OWNER used solely for actor references (createdBy / recordedBy / verifiedBy).
  const existingOwner = await prisma.user.findFirst({
    where: { role: UserRole.OWNER },
    select: { id: true, email: true },
  });
  if (!existingOwner) {
    throw new Error(
      'No existing OWNER account found. Create your OWNER account first before running seed-demo.'
    );
  }
  console.log(`[seed-demo] Using existing OWNER for relations: ${existingOwner.email}`);

  // 1. Demo Users (MANAGER, TRAINER, MEMBER)
  const [managerHash, trainerHash, memberHash] = await Promise.all([
    bcrypt.hash(DEMO_USERS.manager.password, BCRYPT_ROUNDS),
    bcrypt.hash(DEMO_USERS.trainer.password, BCRYPT_ROUNDS),
    bcrypt.hash(DEMO_USERS.member.password, BCRYPT_ROUNDS),
  ]);

  const managerUser = await prisma.user.upsert({
    where: { email: DEMO_USERS.manager.email },
    update: { fullName: DEMO_USERS.manager.fullName, role: UserRole.MANAGER, isActive: true },
    create: {
      fullName: DEMO_USERS.manager.fullName,
      email: DEMO_USERS.manager.email,
      phone: DEMO_USERS.manager.phone,
      passwordHash: managerHash,
      role: UserRole.MANAGER,
      isActive: true,
    },
  });

  const trainerUser = await prisma.user.upsert({
    where: { email: DEMO_USERS.trainer.email },
    update: { fullName: DEMO_USERS.trainer.fullName, role: UserRole.TRAINER, isActive: true },
    create: {
      fullName: DEMO_USERS.trainer.fullName,
      email: DEMO_USERS.trainer.email,
      phone: DEMO_USERS.trainer.phone,
      passwordHash: trainerHash,
      role: UserRole.TRAINER,
      isActive: true,
    },
  });

  const memberUser = await prisma.user.upsert({
    where: { email: DEMO_USERS.member.email },
    update: { fullName: DEMO_USERS.member.fullName, role: UserRole.MEMBER, isActive: true },
    create: {
      fullName: DEMO_USERS.member.fullName,
      email: DEMO_USERS.member.email,
      phone: DEMO_USERS.member.phone,
      passwordHash: memberHash,
      role: UserRole.MEMBER,
      isActive: true,
    },
  });

  console.log(
    `[seed-demo] Demo users ready: ${managerUser.email}, ${trainerUser.email}, ${memberUser.email}`
  );

  // 2. Trainer profile & Weekly Schedule
  const trainer = await prisma.trainer.upsert({
    where: { userId: trainerUser.id },
    update: {
      specialization: 'Strength & Conditioning',
      bio: 'Certified strength coach with 5+ years of transformation and hypertrophy coaching at Repz Gym.',
      experienceYrs: 5,
      schedule: 'Sat–Thu, 6:00 AM – 9:00 PM (Morning & Evening shifts)',
      isPublic: true,
      isActive: true,
    },
    create: {
      userId: trainerUser.id,
      specialization: 'Strength & Conditioning',
      bio: 'Certified strength coach with 5+ years of transformation and hypertrophy coaching at Repz Gym.',
      experienceYrs: 5,
      schedule: 'Sat–Thu, 6:00 AM – 9:00 PM (Morning & Evening shifts)',
      isPublic: true,
      isActive: true,
    },
  });

  const existingAvail = await prisma.trainerAvailability.count({
    where: { trainerId: trainer.id },
  });
  if (existingAvail === 0) {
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

  // 3. Membership Plans (4 plans)
  const planDefs = [
    {
      slug: 'basic-monthly',
      name: 'Basic Monthly',
      durationType: PlanDurationType.MONTHLY,
      durationDays: 30,
      price: 1000,
      benefits: ['Gym floor access', 'Locker room'],
      sortOrder: 1,
    },
    {
      slug: 'standard-quarterly',
      name: 'Standard Quarterly',
      durationType: PlanDurationType.QUARTERLY,
      durationDays: 90,
      price: 2700,
      benefits: ['Gym floor access', 'Cardio zone', 'Trainer guidance'],
      sortOrder: 2,
    },
    {
      slug: 'pro-half-yearly',
      name: 'Pro Half-Yearly',
      durationType: PlanDurationType.HALF_YEARLY,
      durationDays: 180,
      price: 5000,
      benefits: ['All equipment', 'Custom workout plan', 'Diet guidance'],
      sortOrder: 3,
    },
    {
      slug: 'vip-yearly',
      name: 'VIP Yearly',
      durationType: PlanDurationType.YEARLY,
      durationDays: 365,
      price: 9000,
      benefits: ['Full gym access', 'Priority PT slots', 'Monthly BMI tracking'],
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
  const basicPlan = plans[0];
  const standardPlan = plans[1];

  // 4. Demo Members (ACTIVE, Expiring Soon, Inactive, PENDING)
  const demoMember = await prisma.member.upsert({
    where: { email: DEMO_USERS.member.email },
    update: { userId: memberUser.id, trainerId: trainer.id, status: MemberStatus.ACTIVE },
    create: {
      userId: memberUser.id,
      memberCode: 'RG-DEMO-0001',
      qrToken: `QR-DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      fullName: DEMO_USERS.member.fullName,
      phone: DEMO_USERS.member.phone,
      email: DEMO_USERS.member.email,
      address: 'Mirpur-10, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joiningDate: daysAgo(45),
      lastCheckInAt: daysAgo(1),
    },
  });

  const expiringMember = await prisma.member.upsert({
    where: { email: 'tanvir.demo@repzgym.com' },
    update: { trainerId: trainer.id, status: MemberStatus.ACTIVE },
    create: {
      memberCode: 'RG-DEMO-0002',
      qrToken: `QR-DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      fullName: 'Tanvir Hasan',
      phone: '01700000012',
      email: 'tanvir.demo@repzgym.com',
      address: 'Dhanmondi-27, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joiningDate: daysAgo(25),
      lastCheckInAt: daysAgo(2),
    },
  });

  const inactiveMember = await prisma.member.upsert({
    where: { email: 'sadia.demo@repzgym.com' },
    update: { trainerId: trainer.id, status: MemberStatus.ACTIVE },
    create: {
      memberCode: 'RG-DEMO-0003',
      qrToken: `QR-DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      fullName: 'Sadia Akter',
      phone: '01700000013',
      email: 'sadia.demo@repzgym.com',
      address: 'Uttara Sector-7, Dhaka',
      trainerId: trainer.id,
      status: MemberStatus.ACTIVE,
      joiningDate: daysAgo(60),
      lastCheckInAt: daysAgo(12),
    },
  });

  const pendingMember = await prisma.member.upsert({
    where: { email: 'naimur.demo@repzgym.com' },
    update: { status: MemberStatus.PENDING },
    create: {
      memberCode: 'RG-DEMO-0004',
      qrToken: `QR-DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      fullName: 'Naimur Rahman',
      phone: '01700000014',
      email: 'naimur.demo@repzgym.com',
      address: 'Mohammadpur, Dhaka',
      status: MemberStatus.PENDING,
      joiningDate: daysAgo(1),
    },
  });

  // 5. Memberships & Payments (only if demo member has no memberships yet)
  const existingDemoMemberships = await prisma.membership.count({
    where: { memberId: demoMember.id },
  });

  let activeDemoMembershipId = '';
  if (existingDemoMemberships === 0) {
    const m1 = await prisma.membership.create({
      data: {
        memberId: demoMember.id,
        planId: standardPlan.id,
        startDate: daysAgo(45),
        expiryDate: daysAhead(45),
        priceSnapshot: standardPlan.price,
        amountPaid: standardPlan.price,
        status: MembershipStatus.ACTIVE,
      },
    });
    activeDemoMembershipId = m1.id;

    const m2 = await prisma.membership.create({
      data: {
        memberId: expiringMember.id,
        planId: basicPlan.id,
        startDate: daysAgo(25),
        expiryDate: daysAhead(5),
        priceSnapshot: basicPlan.price,
        amountPaid: basicPlan.price,
        status: MembershipStatus.ACTIVE,
      },
    });

    const m3 = await prisma.membership.create({
      data: {
        memberId: inactiveMember.id,
        planId: standardPlan.id,
        startDate: daysAgo(60),
        expiryDate: daysAhead(30),
        priceSnapshot: standardPlan.price,
        amountPaid: standardPlan.price,
        status: MembershipStatus.ACTIVE,
      },
    });

    const m4 = await prisma.membership.create({
      data: {
        memberId: pendingMember.id,
        planId: basicPlan.id,
        startDate: new Date(),
        expiryDate: daysAhead(30),
        priceSnapshot: basicPlan.price,
        amountPaid: new Prisma.Decimal('0.00'),
        status: MembershipStatus.PENDING,
      },
    });

    await prisma.payment.createMany({
      data: [
        {
          memberId: demoMember.id,
          membershipId: m1.id,
          paymentMethod: PaymentMethod.BKASH,
          senderNumber: DEMO_USERS.member.phone,
          receiverNumber: '01711111111',
          amount: standardPlan.price,
          trxId: 'DEMO-TRX-001',
          submittedBy: PaymentSubmittedBy.MEMBER,
          verificationStatus: VerificationStatus.CONFIRMED,
          verifiedById: existingOwner.id,
          verifiedAt: daysAgo(45),
          receiptNumber: 'RCP-DEMO-000001',
        },
        {
          memberId: expiringMember.id,
          membershipId: m2.id,
          paymentMethod: PaymentMethod.NAGAD,
          senderNumber: '01700000012',
          receiverNumber: '01811111111',
          amount: basicPlan.price,
          trxId: 'DEMO-TRX-002',
          submittedBy: PaymentSubmittedBy.MEMBER,
          verificationStatus: VerificationStatus.CONFIRMED,
          verifiedById: existingOwner.id,
          verifiedAt: daysAgo(25),
          receiptNumber: 'RCP-DEMO-000002',
        },
        {
          memberId: inactiveMember.id,
          membershipId: m3.id,
          paymentMethod: PaymentMethod.CASH,
          amount: standardPlan.price,
          trxId: 'DEMO-TRX-003',
          submittedBy: PaymentSubmittedBy.ADMIN,
          verificationStatus: VerificationStatus.CONFIRMED,
          verifiedById: existingOwner.id,
          verifiedAt: daysAgo(60),
          receiptNumber: 'RCP-DEMO-000003',
        },
        {
          memberId: pendingMember.id,
          membershipId: m4.id,
          paymentMethod: PaymentMethod.BKASH,
          senderNumber: '01700000014',
          receiverNumber: '01711111111',
          amount: basicPlan.price,
          trxId: 'DEMO-TRX-PENDING-004',
          submittedBy: PaymentSubmittedBy.MEMBER,
          verificationStatus: VerificationStatus.PENDING_VERIFICATION,
        },
      ],
    });
  } else {
    const found = await prisma.membership.findFirst({
      where: { memberId: demoMember.id, status: MembershipStatus.ACTIVE },
      select: { id: true },
    });
    activeDemoMembershipId = found?.id ?? '';
  }

  // 6. Attendance Logs
  const existingAttendance = await prisma.attendanceLog.count({
    where: { memberId: demoMember.id },
  });
  if (existingAttendance === 0) {
    for (const offset of [6, 5, 3, 2, 1]) {
      const checkIn = new Date(dateOnly(-offset).getTime() + 12 * 60 * 60 * 1000);
      const checkOut = new Date(checkIn.getTime() + 75 * 60 * 1000);
      await prisma.attendanceLog.create({
        data: {
          memberId: demoMember.id,
          checkInDate: dateOnly(-offset),
          checkInAt: checkIn,
          checkOutAt: checkOut,
          method: offset % 2 === 0 ? AttendanceMethod.QR : AttendanceMethod.MANUAL,
          recordedById: managerUser.id,
        },
      });
    }
  }

  // 7. Workout Plans, Assignment & Workout Logs
  const existingWorkout = await prisma.workoutPlan.findFirst({
    where: { title: 'Beginner Full Body 3-Day (Demo)' },
  });
  const workoutPlan =
    existingWorkout ??
    (await prisma.workoutPlan.create({
      data: {
        title: 'Beginner Full Body 3-Day (Demo)',
        goal: 'Muscle Gain',
        difficulty: 'Beginner',
        description: 'Warm up 5-10 min before each session. Rest 60-90 sec between sets.',
        createdByTrainerId: trainer.id,
        isActive: true,
        days: [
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
        ],
      },
    }));

  const hasWorkoutAssignment = await prisma.memberWorkoutPlan.count({
    where: { memberId: demoMember.id, isActive: true },
  });
  if (hasWorkoutAssignment === 0) {
    await prisma.memberWorkoutPlan.create({
      data: {
        memberId: demoMember.id,
        workoutPlanId: workoutPlan.id,
        assignedByTrainerId: trainer.id,
        notes:
          'Focus on controlled form this week. Increase weight by 2.5 kg if 12 reps feel easy.',
        isActive: true,
      },
    });
  }

  const existingLogs = await prisma.workoutLog.count({ where: { memberId: demoMember.id } });
  if (existingLogs === 0) {
    await prisma.workoutLog.createMany({
      data: [
        {
          memberId: demoMember.id,
          planId: workoutPlan.id,
          logDate: dateOnly(0),
          dayLabel: 'Day 1',
          exerciseName: 'Goblet Squat',
          setsDone: 3,
          repsDone: '12,12,10',
          weightKg: new Prisma.Decimal('20.00'),
          completed: true,
        },
        {
          memberId: demoMember.id,
          planId: workoutPlan.id,
          logDate: dateOnly(0),
          dayLabel: 'Day 1',
          exerciseName: 'Dumbbell Bench Press',
          setsDone: 3,
          repsDone: '10,10,9',
          weightKg: new Prisma.Decimal('15.00'),
          completed: true,
        },
        {
          memberId: demoMember.id,
          planId: workoutPlan.id,
          logDate: dateOnly(-2),
          dayLabel: 'Day 2',
          exerciseName: 'Leg Press',
          setsDone: 3,
          repsDone: '12,12,12',
          weightKg: new Prisma.Decimal('80.00'),
          completed: true,
        },
      ],
    });
  }

  // 8. Diet Plan & Assignment
  const existingDiet = await prisma.dietPlan.findFirst({
    where: { title: 'Muscle Gain 2400 kcal (Demo)' },
  });
  const dietPlan =
    existingDiet ??
    (await prisma.dietPlan.create({
      data: {
        title: 'Muscle Gain 2400 kcal (Demo)',
        goal: 'Muscle Gain',
        dailyCalories: 2400,
        waterLiters: new Prisma.Decimal('3.5'),
        description: 'High-protein balanced Bangladeshi meal schedule.',
        createdByTrainerId: trainer.id,
        isActive: true,
        meals: [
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
        ],
      },
    }));

  const hasDietAssignment = await prisma.memberDietPlan.count({
    where: { memberId: demoMember.id, isActive: true },
  });
  if (hasDietAssignment === 0) {
    await prisma.memberDietPlan.create({
      data: {
        memberId: demoMember.id,
        dietPlanId: dietPlan.id,
        assignedByTrainerId: trainer.id,
        notes: 'Drink at least 3.5L water daily. Avoid sugary soft drinks.',
        isActive: true,
      },
    });
  }

  // 9. Body Progress & BMI (6 weeks trend)
  const existingProgress = await prisma.bodyProgress.count({ where: { memberId: demoMember.id } });
  if (existingProgress === 0) {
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
          memberId: demoMember.id,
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

  // 10. PT Training Sessions (across statuses)
  const existingSessions = await prisma.trainingSession.count({
    where: { memberId: demoMember.id },
  });
  if (existingSessions === 0) {
    await prisma.trainingSession.createMany({
      data: [
        {
          trainerId: trainer.id,
          memberId: demoMember.id,
          sessionDate: dateOnly(-5),
          startTime: '07:00',
          endTime: '08:00',
          status: SessionStatus.COMPLETED,
          notes: 'Great squat form',
        },
        {
          trainerId: trainer.id,
          memberId: demoMember.id,
          sessionDate: dateOnly(-2),
          startTime: '08:00',
          endTime: '09:00',
          status: SessionStatus.COMPLETED,
          notes: 'Increased bench press',
        },
        {
          trainerId: trainer.id,
          memberId: demoMember.id,
          sessionDate: dateOnly(-4),
          startTime: '18:00',
          endTime: '19:00',
          status: SessionStatus.ABSENT,
          notes: 'Missed session',
        },
        {
          trainerId: trainer.id,
          memberId: demoMember.id,
          sessionDate: dateOnly(1),
          startTime: '07:00',
          endTime: '08:00',
          status: SessionStatus.CONFIRMED,
          notes: 'Upper body focus',
        },
        {
          trainerId: trainer.id,
          memberId: demoMember.id,
          sessionDate: dateOnly(3),
          startTime: '18:00',
          endTime: '19:00',
          status: SessionStatus.PENDING,
          notes: 'Requesting leg day form check',
        },
      ],
    });
  }

  // 11. Announcements (Pinned + Overview, Event, Info)
  const existingAnnouncements = await prisma.announcement.count({
    where: { title: 'Weekly Off & Holiday Schedule (Demo)' },
  });
  if (existingAnnouncements === 0) {
    await prisma.announcement.createMany({
      data: [
        {
          title: 'Weekly Off & Holiday Schedule (Demo)',
          message:
            'Repz Gym remains open Saturday to Thursday from 6:00 AM to 11:00 PM. Friday morning hours are 7:00 AM to 11:00 AM.',
          priority: AnnouncementPriority.IMPORTANT,
          isPinned: true,
          showOnOverview: true,
          isActive: true,
          createdById: existingOwner.id,
        },
        {
          title: '30-Day Transformation Challenge (Demo)',
          message:
            'Join our upcoming 30-day body transformation challenge. Register with your assigned trainer before next Sunday!',
          priority: AnnouncementPriority.EVENT,
          isPinned: false,
          showOnOverview: false,
          isActive: true,
          createdById: existingOwner.id,
        },
        {
          title: 'New Cable Crossover Machine Installed (Demo)',
          message:
            'Our brand new dual-pulley cable station is now ready for use in the strength zone. Please re-rack attachments after use.',
          priority: AnnouncementPriority.INFO,
          isPinned: false,
          showOnOverview: false,
          isActive: true,
          createdById: managerUser.id,
        },
      ],
    });
  }

  // 12. Freeze Request (with long reason for View Modal test)
  if (activeDemoMembershipId) {
    const existingFreeze = await prisma.membershipFreezeRequest.count({
      where: { memberId: demoMember.id },
    });
    if (existingFreeze === 0) {
      await prisma.membershipFreezeRequest.create({
        data: {
          memberId: demoMember.id,
          membershipId: activeDemoMembershipId,
          startDate: dateOnly(7),
          endDate: dateOnly(15),
          daysCount: 9,
          reason:
            'I will be traveling outside Dhaka for my university final exams and family program from next week. Requesting a 9-day membership freeze so my remaining active days are preserved safely.',
          status: FreezeStatus.PENDING,
        },
      });
    }
  }

  // 13. Gym Expenses (/admin/expenses & Analytics)
  const existingGymExpenses = await prisma.expense.count({
    where: { title: { contains: '(Demo)' } },
  });
  if (existingGymExpenses === 0) {
    await prisma.expense.createMany({
      data: [
        {
          title: 'Monthly Gym Rent (Demo)',
          category: ExpenseCategory.RENT,
          amount: new Prisma.Decimal('25000.00'),
          paymentMethod: PaymentMethod.CASH,
          expenseDate: dateOnly(-20),
          recordedById: existingOwner.id,
        },
        {
          title: 'Electricity & AC Bill (Demo)',
          category: ExpenseCategory.UTILITY,
          amount: new Prisma.Decimal('6500.00'),
          paymentMethod: PaymentMethod.BKASH,
          expenseDate: dateOnly(-10),
          recordedById: managerUser.id,
        },
        {
          title: 'Staff Salary (Demo)',
          category: ExpenseCategory.SALARY,
          amount: new Prisma.Decimal('18000.00'),
          paymentMethod: PaymentMethod.CASH,
          expenseDate: dateOnly(-5),
          recordedById: existingOwner.id,
        },
        {
          title: 'Dumbbell Rack Maintenance (Demo)',
          category: ExpenseCategory.MAINTENANCE,
          amount: new Prisma.Decimal('2200.00'),
          paymentMethod: PaymentMethod.NAGAD,
          expenseDate: dateOnly(-2),
          recordedById: managerUser.id,
        },
      ],
    });
  }

  // 14. Member Personal Expenses (/member/expenses)
  const existingPersonalExpenses = await prisma.memberExpense.count({
    where: { memberId: demoMember.id },
  });
  if (existingPersonalExpenses === 0) {
    await prisma.memberExpense.createMany({
      data: [
        {
          memberId: demoMember.id,
          title: 'Whey Protein 2kg',
          category: MemberExpenseCategory.SUPPLEMENTS,
          amount: new Prisma.Decimal('3500.00'),
          expenseDate: dateOnly(-8),
          note: 'Chocolate flavor',
        },
        {
          memberId: demoMember.id,
          title: 'Eggs, Oats & Chicken Breast',
          category: MemberExpenseCategory.DIET_FOOD,
          amount: new Prisma.Decimal('1800.00'),
          expenseDate: dateOnly(-4),
          note: 'Weekly meal prep',
        },
        {
          memberId: demoMember.id,
          title: 'Lifting Straps & Gloves',
          category: MemberExpenseCategory.GEAR,
          amount: new Prisma.Decimal('650.00'),
          expenseDate: dateOnly(-2),
          note: 'Mirpur sports shop',
        },
        {
          memberId: demoMember.id,
          title: 'Gym Transport',
          category: MemberExpenseCategory.TRANSPORT,
          amount: new Prisma.Decimal('400.00'),
          expenseDate: dateOnly(0),
        },
      ],
    });
  }

  console.log('[seed-demo] ✅ Demo accounts & rich test data seeded successfully!');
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
