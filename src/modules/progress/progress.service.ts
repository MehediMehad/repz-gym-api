import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, parseDateOnly } from '../../utils/date';
import type { CreateProgressInput } from './progress.schema';

export type BmiCategory = 'Underweight' | 'Normal' | 'Overweight' | 'Obese' | null;

function calculateBmi(weightKg: number, heightCm: number | null): number | null {
  if (!heightCm || heightCm <= 0) return null;
  const heightM = heightCm / 100;
  return Math.round((weightKg / (heightM * heightM)) * 10) / 10;
}

function getBmiCategory(bmi: number | null): BmiCategory {
  if (bmi === null) return null;
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Normal';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export class ProgressService {
  private static async resolveTargetMemberId(
    actor: { id: string; role: UserRole },
    requestedMemberId?: string
  ): Promise<string> {
    if (actor.role === UserRole.MEMBER) {
      const member = await prisma.member.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!member) {
        throw AppError.notFound('Member profile not found.');
      }
      return member.id;
    }

    if (!requestedMemberId) {
      throw AppError.badRequest('memberId query parameter is required.');
    }

    const member = await prisma.member.findUnique({
      where: { id: requestedMemberId },
      select: { id: true, trainerId: true },
    });
    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    if (actor.role === UserRole.TRAINER) {
      const trainer = await prisma.trainer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!trainer || member.trainerId !== trainer.id) {
        throw AppError.forbidden('You can only view progress for your assigned members.');
      }
    }

    return member.id;
  }

  static async list(actor: { id: string; role: UserRole }, requestedMemberId?: string) {
    const memberId = await this.resolveTargetMemberId(actor, requestedMemberId);

    const rows = await prisma.bodyProgress.findMany({
      where: { memberId },
      orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    const items = rows.map((r) => {
      const bmi = r.bmi !== null ? Number(r.bmi) : null;
      return {
        id: r.id,
        recordedAt: formatDateOnly(r.recordedAt),
        weightKg: Number(r.weightKg),
        heightCm: r.heightCm !== null ? Number(r.heightCm) : null,
        bmi,
        bmiCategory: getBmiCategory(bmi),
        bodyFatPct: r.bodyFatPct !== null ? Number(r.bodyFatPct) : null,
        chestCm: r.chestCm !== null ? Number(r.chestCm) : null,
        waistCm: r.waistCm !== null ? Number(r.waistCm) : null,
        armCm: r.armCm !== null ? Number(r.armCm) : null,
        note: r.note,
        createdAt: r.createdAt,
      };
    });

    const latest = items[0] ?? null;
    const oldest = items.length > 0 ? items[items.length - 1] : null;
    const lastKnownHeightCm = items.find((i) => i.heightCm !== null)?.heightCm ?? null;
    const weightChange =
      latest && oldest ? Math.round((latest.weightKg - oldest.weightKg) * 10) / 10 : null;

    return {
      summary: {
        count: items.length,
        latestWeight: latest?.weightKg ?? null,
        startingWeight: oldest?.weightKg ?? null,
        weightChange,
        latestBmi: latest?.bmi ?? null,
        bmiCategory: latest?.bmiCategory ?? null,
        lastKnownHeightCm,
      },
      items,
    };
  }

  static async create(actor: { id: string; role: UserRole }, input: CreateProgressInput) {
    const member = await prisma.member.findUnique({
      where: { userId: actor.id },
      select: { id: true },
    });
    if (!member) {
      throw AppError.notFound('Member profile not found.');
    }

    let heightCm = input.heightCm ?? null;
    if (heightCm === null) {
      const previous = await prisma.bodyProgress.findFirst({
        where: { memberId: member.id, heightCm: { not: null } },
        orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
        select: { heightCm: true },
      });
      heightCm = previous?.heightCm ? Number(previous.heightCm) : null;
    }

    const bmi = calculateBmi(input.weightKg, heightCm);

    const created = await prisma.bodyProgress.create({
      data: {
        memberId: member.id,
        recordedAt: parseDateOnly(input.recordedAt),
        weightKg: new Prisma.Decimal(input.weightKg.toFixed(2)),
        heightCm: heightCm !== null ? new Prisma.Decimal(heightCm.toFixed(2)) : null,
        bmi: bmi !== null ? new Prisma.Decimal(bmi.toFixed(1)) : null,
        bodyFatPct:
          input.bodyFatPct != null ? new Prisma.Decimal(input.bodyFatPct.toFixed(1)) : null,
        chestCm: input.chestCm != null ? new Prisma.Decimal(input.chestCm.toFixed(2)) : null,
        waistCm: input.waistCm != null ? new Prisma.Decimal(input.waistCm.toFixed(2)) : null,
        armCm: input.armCm != null ? new Prisma.Decimal(input.armCm.toFixed(2)) : null,
        note: input.note ?? null,
      },
    });

    return {
      id: created.id,
      recordedAt: formatDateOnly(created.recordedAt),
      weightKg: Number(created.weightKg),
      heightCm: created.heightCm !== null ? Number(created.heightCm) : null,
      bmi: created.bmi !== null ? Number(created.bmi) : null,
      bmiCategory: getBmiCategory(created.bmi !== null ? Number(created.bmi) : null),
    };
  }

  static async remove(id: string, actor: { id: string; role: UserRole }) {
    const existing = await prisma.bodyProgress.findUnique({
      where: { id },
      include: { member: { select: { userId: true } } },
    });
    if (!existing) {
      throw AppError.notFound('Progress record not found.');
    }

    if (actor.role === UserRole.MEMBER && existing.member.userId !== actor.id) {
      throw AppError.forbidden('You can only delete your own progress records.');
    }

    await prisma.bodyProgress.delete({ where: { id } });
    return { id };
  }
}
