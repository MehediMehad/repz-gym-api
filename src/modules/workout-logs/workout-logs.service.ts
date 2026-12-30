import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, getDhakaDateOnly, parseDateOnly } from '../../utils/date';
import type { UpsertWorkoutLogInput } from './workout-logs.schema';

export class WorkoutLogsService {
  static async list(actor: { id: string; role: UserRole }, date?: string, memberIdParam?: string) {
    let memberId = memberIdParam ?? '';

    if (actor.role === UserRole.MEMBER) {
      const member = await prisma.member.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!member) throw AppError.notFound('Member profile not found.');
      memberId = member.id;
    } else if (!memberId) {
      throw AppError.badRequest('memberId query parameter is required.');
    } else if (actor.role === UserRole.TRAINER) {
      const [trainer, member] = await Promise.all([
        prisma.trainer.findUnique({ where: { userId: actor.id }, select: { id: true } }),
        prisma.member.findUnique({ where: { id: memberId }, select: { trainerId: true } }),
      ]);
      if (!trainer || !member || member.trainerId !== trainer.id) {
        throw AppError.forbidden('You can only view logs for your assigned members.');
      }
    }

    const targetDate = date ? parseDateOnly(date) : getDhakaDateOnly();
    const sevenDaysAgo = new Date(targetDate.getTime() - 6 * 24 * 60 * 60 * 1000);

    const [items, recentDays] = await Promise.all([
      prisma.workoutLog.findMany({
        where: { memberId, logDate: targetDate },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.workoutLog.groupBy({
        by: ['logDate'],
        where: {
          memberId,
          completed: true,
          logDate: { gte: sevenDaysAgo, lte: targetDate },
        },
      }),
    ]);

    return {
      date: formatDateOnly(targetDate),
      activeDaysLast7: recentDays.length,
      items: items.map((l) => ({
        id: l.id,
        planId: l.planId,
        logDate: formatDateOnly(l.logDate),
        dayLabel: l.dayLabel,
        exerciseName: l.exerciseName,
        setsDone: l.setsDone,
        repsDone: l.repsDone,
        weightKg: l.weightKg !== null ? Number(l.weightKg) : null,
        completed: l.completed,
      })),
    };
  }

  static async upsert(actor: { id: string; role: UserRole }, input: UpsertWorkoutLogInput) {
    const member = await prisma.member.findUnique({
      where: { userId: actor.id },
      select: { id: true },
    });
    if (!member) throw AppError.notFound('Member profile not found.');

    const logDate = parseDateOnly(input.logDate);

    const saved = await prisma.workoutLog.upsert({
      where: {
        memberId_logDate_dayLabel_exerciseName: {
          memberId: member.id,
          logDate,
          dayLabel: input.dayLabel,
          exerciseName: input.exerciseName,
        },
      },
      update: {
        planId: input.planId ?? null,
        setsDone: input.setsDone ?? null,
        repsDone: input.repsDone ?? null,
        weightKg: input.weightKg != null ? new Prisma.Decimal(input.weightKg.toFixed(2)) : null,
        completed: input.completed,
      },
      create: {
        memberId: member.id,
        planId: input.planId ?? null,
        logDate,
        dayLabel: input.dayLabel,
        exerciseName: input.exerciseName,
        setsDone: input.setsDone ?? null,
        repsDone: input.repsDone ?? null,
        weightKg: input.weightKg != null ? new Prisma.Decimal(input.weightKg.toFixed(2)) : null,
        completed: input.completed,
      },
    });

    return {
      ...saved,
      logDate: formatDateOnly(saved.logDate),
      weightKg: saved.weightKg !== null ? Number(saved.weightKg) : null,
    };
  }

  static async remove(id: string, actor: { id: string; role: UserRole }) {
    const existing = await prisma.workoutLog.findUnique({
      where: { id },
      include: { member: { select: { userId: true } } },
    });
    if (!existing) throw AppError.notFound('Workout log not found.');
    if (actor.role === UserRole.MEMBER && existing.member.userId !== actor.id) {
      throw AppError.forbidden('You can only delete your own workout logs.');
    }

    await prisma.workoutLog.delete({ where: { id } });
    return { id };
  }
}
