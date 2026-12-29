import { AttendanceMethod, MemberStatus, MembershipStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, getDhakaDateOnly, parseDateOnly } from '../../utils/date';
import { normalizeBdPhone } from '../../utils/phone';
import { AuditService } from '../audit/audit.service';

export type ScanOutcome =
  | 'CHECKED_IN'
  | 'ALREADY_CHECKED_IN'
  | 'CHECKED_OUT'
  | 'ALREADY_COMPLETED';

const CHECK_OUT_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

export class AttendanceService {
  private static async processCheckInOrOut(
    memberId: string,
    method: AttendanceMethod,
    actor: { id: string; role: UserRole },
    note?: string
  ) {
    const member = await prisma.member.findUnique({
      where: { id: memberId },
      include: {
        memberships: {
          where: { status: { not: MembershipStatus.CANCELLED } },
          orderBy: { expiryDate: 'desc' },
          take: 1,
          include: {
            plan: { select: { name: true } },
          },
        },
      },
    });

    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    const latestMembership = member.memberships[0] ?? null;
    const isExpired =
      latestMembership !== null && latestMembership.expiryDate.getTime() < Date.now();
    const outstanding = latestMembership
      ? Math.max(0, Number(latestMembership.priceSnapshot) - Number(latestMembership.amountPaid))
      : 0;

    if (member.status !== MemberStatus.ACTIVE || isExpired) {
      const reason =
        member.status === MemberStatus.PENDING
          ? 'Membership is pending admin verification.'
          : member.status === MemberStatus.ARCHIVED
            ? 'This member account is archived.'
            : member.status === MemberStatus.INACTIVE
              ? 'This member is currently inactive.'
              : 'Membership has expired. Please renew before checking in.';

      throw AppError.conflict(reason, {
        allowed: false,
        member: {
          id: member.id,
          memberCode: member.memberCode,
          fullName: member.fullName,
          status: isExpired ? MemberStatus.EXPIRED : member.status,
          expiryDate: latestMembership?.expiryDate ?? null,
          outstanding,
        },
      });
    }

    const checkInDate = getDhakaDateOnly();
    const now = new Date();

    const existing = await prisma.attendanceLog.findUnique({
      where: {
        memberId_checkInDate: {
          memberId: member.id,
          checkInDate,
        },
      },
    });

    let outcome: ScanOutcome;
    let record;
    let retryAfterMinutes: number | null = null;

    if (!existing) {
      record = await prisma.$transaction(async (tx) => {
        const created = await tx.attendanceLog.create({
          data: {
            memberId: member.id,
            checkInDate,
            checkInAt: now,
            method,
            recordedById: actor.id,
            note: note ?? null,
          },
        });
        await tx.member.update({
          where: { id: member.id },
          data: { lastCheckInAt: now },
        });
        return created;
      });
      outcome = 'CHECKED_IN';
    } else if (!existing.checkOutAt) {
      const elapsedMs = now.getTime() - existing.checkInAt.getTime();
      if (elapsedMs < CHECK_OUT_COOLDOWN_MS) {
        record = existing;
        outcome = 'ALREADY_CHECKED_IN';
        retryAfterMinutes = Math.max(1, Math.ceil((CHECK_OUT_COOLDOWN_MS - elapsedMs) / 60_000));
      } else {
        record = await prisma.attendanceLog.update({
          where: { id: existing.id },
          data: { checkOutAt: now },
        });
        outcome = 'CHECKED_OUT';
      }
    } else {
      record = existing;
      outcome = 'ALREADY_COMPLETED';
    }

    if (outcome === 'CHECKED_IN' || outcome === 'CHECKED_OUT') {
      await AuditService.record({
        actorUserId: actor.id,
        actorRole: actor.role,
        action: `ATTENDANCE_${outcome}`,
        entityType: 'AttendanceLog',
        entityId: record.id,
        metadata: {
          memberCode: member.memberCode,
          method,
        },
      });
    }

    return {
      outcome,
      retryAfterMinutes,
      date: formatDateOnly(checkInDate),
      warning: outstanding > 0 ? `Outstanding due: ৳${outstanding.toLocaleString('en-BD')}` : null,
      attendance: {
        id: record.id,
        checkInAt: record.checkInAt,
        checkOutAt: record.checkOutAt,
        method: record.method,
      },
      member: {
        id: member.id,
        memberCode: member.memberCode,
        fullName: member.fullName,
        phone: member.phone,
        status: member.status,
        planName: latestMembership?.plan.name ?? null,
        expiryDate: latestMembership?.expiryDate ?? null,
        outstanding,
      },
    };
  }

  static async scanByQr(qrToken: string, actor: { id: string; role: UserRole }) {
    const member = await prisma.member.findUnique({
      where: { qrToken },
      select: { id: true },
    });

    if (!member) {
      throw AppError.notFound('Invalid or regenerated QR code. Please refresh your Member Portal.');
    }

    return this.processCheckInOrOut(member.id, AttendanceMethod.QR, actor);
  }

  static async manualCheckIn(
    identifier: string,
    actor: { id: string; role: UserRole },
    note?: string
  ) {
    const normalizedPhone = normalizeBdPhone(identifier);

    const member = await prisma.member.findFirst({
      where: {
        OR: [
          { id: identifier },
          { memberCode: { equals: identifier, mode: 'insensitive' } },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      },
      select: { id: true },
    });

    if (!member) {
      throw AppError.notFound('No member found matching that Member Code, phone, or ID.');
    }

    return this.processCheckInOrOut(member.id, AttendanceMethod.MANUAL, actor, note);
  }

  static async listByDate(dateString?: string, search?: string) {
    const targetDate = parseDateOnly(dateString);
    const trimmedSearch = search?.trim();

    const items = await prisma.attendanceLog.findMany({
      where: {
        checkInDate: targetDate,
        ...(trimmedSearch
          ? {
              member: {
                OR: [
                  { fullName: { contains: trimmedSearch, mode: 'insensitive' } },
                  { phone: { contains: trimmedSearch, mode: 'insensitive' } },
                  { memberCode: { contains: trimmedSearch, mode: 'insensitive' } },
                ],
              },
            }
          : {}),
      },
      orderBy: { checkInAt: 'desc' },
      include: {
        member: {
          select: {
            id: true,
            memberCode: true,
            fullName: true,
            phone: true,
            status: true,
          },
        },
        recordedBy: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
    });

    return {
      date: formatDateOnly(targetDate),
      summary: {
        totalCheckIns: items.length,
        currentlyInside: items.filter((item) => !item.checkOutAt).length,
        checkedOut: items.filter((item) => Boolean(item.checkOutAt)).length,
      },
      items,
    };
  }

  static async updateRecord(
    id: string,
    input: { checkInAt?: string; checkOutAt?: string | null; note?: string | null },
    actor: { id: string; role: UserRole }
  ) {
    const existing = await prisma.attendanceLog.findUnique({
      where: { id },
      include: { member: { select: { memberCode: true, fullName: true } } },
    });

    if (!existing) {
      throw AppError.notFound('Attendance record not found.');
    }

    const nextCheckIn = input.checkInAt ? new Date(input.checkInAt) : existing.checkInAt;
    const nextCheckOut =
      input.checkOutAt === undefined
        ? existing.checkOutAt
        : input.checkOutAt === null
          ? null
          : new Date(input.checkOutAt);

    if (nextCheckOut && nextCheckOut.getTime() < nextCheckIn.getTime()) {
      throw AppError.badRequest('Check-Out time cannot be earlier than Check-In time.');
    }

    const updated = await prisma.attendanceLog.update({
      where: { id },
      data: {
        checkInAt: nextCheckIn,
        checkOutAt: nextCheckOut,
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
      include: {
        member: {
          select: {
            id: true,
            memberCode: true,
            fullName: true,
            phone: true,
            status: true,
          },
        },
        recordedBy: {
          select: { id: true, fullName: true },
        },
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'ATTENDANCE_MANUALLY_UPDATED',
      entityType: 'AttendanceLog',
      entityId: updated.id,
      metadata: {
        memberCode: existing.member.memberCode,
        checkInAt: nextCheckIn.toISOString(),
        checkOutAt: nextCheckOut ? nextCheckOut.toISOString() : null,
      },
    });

    return updated;
  }
}
