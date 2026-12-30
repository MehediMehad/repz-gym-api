import { DayOfWeek, MemberStatus, SessionStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, getDhakaDateOnly, parseDateOnly } from '../../utils/date';
import { AuditService } from '../audit/audit.service';
import type {
  AvailabilityShiftInput,
  BookSessionInput,
  ReplaceAvailabilityInput,
  UpdateSessionStatusInput,
} from './schedule.schema';

const DAY_ORDER: DayOfWeek[] = [
  DayOfWeek.SATURDAY,
  DayOfWeek.SUNDAY,
  DayOfWeek.MONDAY,
  DayOfWeek.TUESDAY,
  DayOfWeek.WEDNESDAY,
  DayOfWeek.THURSDAY,
  DayOfWeek.FRIDAY,
];

const DAY_SHORT: Record<DayOfWeek, string> = {
  SATURDAY: 'Sat',
  SUNDAY: 'Sun',
  MONDAY: 'Mon',
  TUESDAY: 'Tue',
  WEDNESDAY: 'Wed',
  THURSDAY: 'Thu',
  FRIDAY: 'Fri',
};

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  DayOfWeek.SUNDAY,
  DayOfWeek.MONDAY,
  DayOfWeek.TUESDAY,
  DayOfWeek.WEDNESDAY,
  DayOfWeek.THURSDAY,
  DayOfWeek.FRIDAY,
  DayOfWeek.SATURDAY,
];

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatTime12h(time: string): string {
  const [hRaw, m] = time.split(':').map(Number);
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function buildScheduleSummary(shifts: AvailabilityShiftInput[]): string | null {
  const active = shifts.filter((s) => s.isActive);
  if (active.length === 0) return null;

  const uniqueTimes = Array.from(new Set(active.map((s) => `${s.startTime}-${s.endTime}`)));
  const dayIndices = Array.from(new Set(active.map((s) => DAY_ORDER.indexOf(s.dayOfWeek)))).sort(
    (a, b) => a - b
  );

  const dayLabel =
    dayIndices.length > 2 &&
    dayIndices[dayIndices.length - 1] - dayIndices[0] === dayIndices.length - 1
      ? `${DAY_SHORT[DAY_ORDER[dayIndices[0]]]}–${DAY_SHORT[DAY_ORDER[dayIndices[dayIndices.length - 1]]]}`
      : dayIndices.map((idx) => DAY_SHORT[DAY_ORDER[idx]]).join(', ');

  if (uniqueTimes.length === 1) {
    const [start, end] = uniqueTimes[0].split('-');
    return `${dayLabel}, ${formatTime12h(start)} – ${formatTime12h(end)}`;
  }

  return `${dayLabel} (${active.length} shifts)`;
}

function assertNoOverlappingShifts(shifts: AvailabilityShiftInput[]) {
  const byDay = new Map<DayOfWeek, AvailabilityShiftInput[]>();
  for (const shift of shifts) {
    if (!shift.isActive) continue;
    const list = byDay.get(shift.dayOfWeek) ?? [];
    list.push(shift);
    byDay.set(shift.dayOfWeek, list);
  }

  for (const [day, list] of byDay.entries()) {
    const sorted = [...list].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
    for (let i = 1; i < sorted.length; i++) {
      if (toMinutes(sorted[i].startTime) < toMinutes(sorted[i - 1].endTime)) {
        throw AppError.badRequest(
          `Overlapping shifts detected on ${DAY_SHORT[day]} (${sorted[i - 1].startTime}-${sorted[i - 1].endTime} and ${sorted[i].startTime}-${sorted[i].endTime}).`
        );
      }
    }
  }
}

export class ScheduleService {
  static async resolveTrainerScope(actor: { id: string; role: UserRole }, trainerId: string) {
    const trainer = await prisma.trainer.findUnique({
      where: { id: trainerId },
      include: { user: { select: { fullName: true } } },
    });
    if (!trainer) {
      throw AppError.notFound('Trainer not found.');
    }

    if (actor.role === UserRole.TRAINER && trainer.userId !== actor.id) {
      throw AppError.forbidden('You can only access your own schedule.');
    }

    return trainer;
  }

  static async getAvailability(trainerId: string, actor: { id: string; role: UserRole }) {
    const trainer = await this.resolveTrainerScope(actor, trainerId);
    const items = await prisma.trainerAvailability.findMany({
      where: { trainerId: trainer.id },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });

    items.sort(
      (a, b) =>
        DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek) ||
        toMinutes(a.startTime) - toMinutes(b.startTime)
    );

    return {
      trainer: {
        id: trainer.id,
        fullName: trainer.user.fullName,
        scheduleSummary: trainer.schedule,
      },
      shifts: items,
    };
  }

  static async replaceAvailability(
    trainerId: string,
    input: ReplaceAvailabilityInput,
    actor: { id: string; role: UserRole }
  ) {
    const trainer = await this.resolveTrainerScope(actor, trainerId);
    assertNoOverlappingShifts(input.shifts);

    const summary = buildScheduleSummary(input.shifts);

    const shifts = await prisma.$transaction(async (tx) => {
      await tx.trainerAvailability.deleteMany({ where: { trainerId: trainer.id } });

      if (input.shifts.length > 0) {
        await tx.trainerAvailability.createMany({
          data: input.shifts.map((shift) => ({
            trainerId: trainer.id,
            dayOfWeek: shift.dayOfWeek,
            startTime: shift.startTime,
            endTime: shift.endTime,
            slotMinutes: shift.slotMinutes,
            maxPerSlot: shift.maxPerSlot,
            isActive: shift.isActive,
          })),
        });
      }

      await tx.trainer.update({
        where: { id: trainer.id },
        data: { schedule: summary },
      });

      return tx.trainerAvailability.findMany({
        where: { trainerId: trainer.id },
      });
    });

    shifts.sort(
      (a, b) =>
        DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek) ||
        toMinutes(a.startTime) - toMinutes(b.startTime)
    );

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'SCHEDULE_UPDATED',
      entityType: 'Trainer',
      entityId: trainer.id,
      metadata: { shiftsCount: input.shifts.length, summary },
    });

    return {
      trainerId: trainer.id,
      scheduleSummary: summary,
      shifts,
    };
  }

  static async getSlotsForDate(
    trainerId: string,
    dateStr: string,
    actor: { id: string; role: UserRole }
  ) {
    const trainer = await this.resolveTrainerScope(actor, trainerId);
    const targetDate = parseDateOnly(dateStr);
    const dayOfWeek = JS_DAY_TO_ENUM[targetDate.getUTCDay()];

    const [shifts, existingSessions, currentMember] = await Promise.all([
      prisma.trainerAvailability.findMany({
        where: { trainerId: trainer.id, dayOfWeek, isActive: true },
        orderBy: { startTime: 'asc' },
      }),
      prisma.trainingSession.findMany({
        where: {
          trainerId: trainer.id,
          sessionDate: targetDate,
          status: { in: [SessionStatus.PENDING, SessionStatus.CONFIRMED] },
        },
        select: { startTime: true, memberId: true },
      }),
      actor.role === UserRole.MEMBER
        ? prisma.member.findUnique({ where: { userId: actor.id }, select: { id: true } })
        : Promise.resolve(null),
    ]);

    const slots: {
      startTime: string;
      endTime: string;
      label: string;
      bookedCount: number;
      maxPerSlot: number;
      remainingCapacity: number;
      isFull: boolean;
      isBookedByMe: boolean;
    }[] = [];

    for (const shift of shifts) {
      const startMin = toMinutes(shift.startTime);
      const endMin = toMinutes(shift.endTime);
      for (
        let cursor = startMin;
        cursor + shift.slotMinutes <= endMin;
        cursor += shift.slotMinutes
      ) {
        const s = fromMinutes(cursor);
        const e = fromMinutes(cursor + shift.slotMinutes);
        const matching = existingSessions.filter((sess) => sess.startTime === s);
        const bookedCount = matching.length;
        const remainingCapacity = Math.max(0, shift.maxPerSlot - bookedCount);
        const isBookedByMe = Boolean(
          currentMember && matching.some((sess) => sess.memberId === currentMember.id)
        );
        slots.push({
          startTime: s,
          endTime: e,
          label: `${formatTime12h(s)} – ${formatTime12h(e)}`,
          bookedCount,
          maxPerSlot: shift.maxPerSlot,
          remainingCapacity,
          isFull: remainingCapacity === 0,
          isBookedByMe,
        });
      }
    }

    return {
      date: formatDateOnly(targetDate),
      dayOfWeek,
      trainerId: trainer.id,
      trainerName: trainer.user.fullName,
      slots,
    };
  }

  static async listSessions(
    params: { date?: string; status?: SessionStatus; trainerId?: string },
    actor: { id: string; role: UserRole }
  ) {
    const where: {
      sessionDate?: Date;
      status?: SessionStatus;
      trainerId?: string;
      memberId?: string;
    } = {};

    if (params.date) {
      where.sessionDate = parseDateOnly(params.date);
    }
    if (params.status) {
      where.status = params.status;
    }

    if (actor.role === UserRole.TRAINER) {
      const trainer = await prisma.trainer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!trainer) throw AppError.notFound('Trainer profile not found.');
      where.trainerId = trainer.id;
    } else if (actor.role === UserRole.MEMBER) {
      const member = await prisma.member.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!member) throw AppError.notFound('Member profile not found.');
      where.memberId = member.id;
    } else if (params.trainerId) {
      where.trainerId = params.trainerId;
    }

    const items = await prisma.trainingSession.findMany({
      where,
      orderBy: [{ sessionDate: 'desc' }, { startTime: 'asc' }],
      take: 150,
      include: {
        trainer: { select: { id: true, user: { select: { fullName: true } } } },
        member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
      },
    });

    return items.map((s) => ({
      id: s.id,
      trainerId: s.trainerId,
      trainerName: s.trainer.user.fullName,
      member: s.member,
      sessionDate: formatDateOnly(s.sessionDate),
      startTime: s.startTime,
      endTime: s.endTime,
      timeLabel: `${formatTime12h(s.startTime)} – ${formatTime12h(s.endTime)}`,
      status: s.status,
      notes: s.notes,
      createdAt: s.createdAt,
    }));
  }

  static async bookSession(input: BookSessionInput, actor: { id: string; role: UserRole }) {
    const targetDate = parseDateOnly(input.sessionDate);
    const todayDhaka = getDhakaDateOnly();
    if (targetDate.getTime() < todayDhaka.getTime()) {
      throw AppError.badRequest('Cannot book a session on a past date.');
    }

    let memberId = input.memberId ?? '';
    if (actor.role === UserRole.MEMBER) {
      const member = await prisma.member.findUnique({
        where: { userId: actor.id },
        select: { id: true, status: true },
      });
      if (!member) throw AppError.notFound('Member profile not found.');
      if (member.status !== MemberStatus.ACTIVE) {
        throw AppError.forbidden('Only active members can book training sessions.');
      }
      memberId = member.id;
    } else if (!memberId) {
      throw AppError.badRequest('Member is required.');
    }

    const dayOfWeek = JS_DAY_TO_ENUM[targetDate.getUTCDay()];
    const startMin = toMinutes(input.startTime);
    const endMin = toMinutes(input.endTime);

    const created = await prisma.$transaction(async (tx) => {
      const [trainer, member, shifts] = await Promise.all([
        tx.trainer.findFirst({
          where: { id: input.trainerId, isActive: true },
          select: { id: true },
        }),
        tx.member.findUnique({
          where: { id: memberId },
          select: { id: true, memberCode: true },
        }),
        tx.trainerAvailability.findMany({
          where: { trainerId: input.trainerId, dayOfWeek, isActive: true },
        }),
      ]);

      if (!trainer) throw AppError.badRequest('Selected trainer is unavailable.');
      if (!member) throw AppError.notFound('Member not found.');

      const coveringShift = shifts.find(
        (sh) => toMinutes(sh.startTime) <= startMin && toMinutes(sh.endTime) >= endMin
      );
      if (!coveringShift) {
        throw AppError.badRequest('Trainer is not available during the selected time slot.');
      }

      const activeInSlot = await tx.trainingSession.findMany({
        where: {
          trainerId: input.trainerId,
          sessionDate: targetDate,
          startTime: input.startTime,
          status: { in: [SessionStatus.PENDING, SessionStatus.CONFIRMED] },
        },
        select: { memberId: true },
      });

      if (activeInSlot.some((s) => s.memberId === member.id)) {
        throw AppError.conflict('This member has already booked this time slot.');
      }

      if (activeInSlot.length >= coveringShift.maxPerSlot) {
        throw AppError.conflict('This time slot is fully booked.');
      }

      const initialStatus =
        actor.role === UserRole.MEMBER ? SessionStatus.PENDING : SessionStatus.CONFIRMED;

      return tx.trainingSession.create({
        data: {
          trainerId: trainer.id,
          memberId: member.id,
          sessionDate: targetDate,
          startTime: input.startTime,
          endTime: input.endTime,
          status: initialStatus,
          notes: input.notes ?? null,
        },
      });
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'SESSION_BOOKED',
      entityType: 'TrainingSession',
      entityId: created.id,
      metadata: {
        trainerId: created.trainerId,
        memberId: created.memberId,
        sessionDate: input.sessionDate,
        startTime: input.startTime,
      },
    });

    return {
      ...created,
      sessionDate: formatDateOnly(created.sessionDate),
    };
  }

  static async updateSessionStatus(
    id: string,
    input: UpdateSessionStatusInput,
    actor: { id: string; role: UserRole }
  ) {
    const existing = await prisma.trainingSession.findUnique({
      where: { id },
      include: {
        trainer: { select: { userId: true } },
        member: { select: { userId: true } },
      },
    });

    if (!existing) {
      throw AppError.notFound('Training session not found.');
    }

    if (actor.role === UserRole.TRAINER && existing.trainer.userId !== actor.id) {
      throw AppError.forbidden('You can only update your own sessions.');
    }

    if (actor.role === UserRole.MEMBER) {
      if (existing.member.userId !== actor.id) {
        throw AppError.forbidden('You can only cancel your own sessions.');
      }
      if (input.status !== SessionStatus.CANCELLED) {
        throw AppError.forbidden('Members can only cancel their own sessions.');
      }
      if (
        existing.status !== SessionStatus.PENDING &&
        existing.status !== SessionStatus.CONFIRMED
      ) {
        throw AppError.badRequest('This session can no longer be cancelled.');
      }
    }

    const updated = await prisma.trainingSession.update({
      where: { id },
      data: {
        status: input.status,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.status === SessionStatus.CANCELLED ? { cancelledBy: actor.id } : {}),
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'SESSION_STATUS_CHANGED',
      entityType: 'TrainingSession',
      entityId: updated.id,
      metadata: { from: existing.status, to: updated.status },
    });

    return {
      ...updated,
      sessionDate: formatDateOnly(updated.sessionDate),
    };
  }
}
