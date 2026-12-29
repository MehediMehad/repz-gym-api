import { UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { AuditService } from '../audit/audit.service';
import type { AssignMemberTrainerInput, UpdateTrainerInput } from './trainers.schema';

export class TrainersService {
  static async list() {
    const trainers = await prisma.trainer.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            isActive: true,
          },
        },
        _count: {
          select: {
            assignedMembers: true,
          },
        },
      },
    });

    return trainers.map((t) => ({
      id: t.id,
      userId: t.userId,
      fullName: t.user.fullName,
      email: t.user.email,
      phone: t.user.phone,
      specialization: t.specialization,
      bio: t.bio,
      experienceYrs: t.experienceYrs,
      schedule: t.schedule,
      isPublic: t.isPublic,
      isActive: t.isActive && t.user.isActive,
      assignedMembersCount: t._count.assignedMembers,
    }));
  }

  static async update(
    id: string,
    input: UpdateTrainerInput,
    actor: { id: string; role: UserRole }
  ) {
    const updated = await prisma.trainer.update({
      where: { id },
      data: {
        ...(input.specialization !== undefined ? { specialization: input.specialization } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.experienceYrs !== undefined ? { experienceYrs: input.experienceYrs } : {}),
        ...(input.schedule !== undefined ? { schedule: input.schedule } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: {
        user: { select: { fullName: true, email: true } },
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'TRAINER_UPDATED',
      entityType: 'Trainer',
      entityId: updated.id,
      metadata: { fullName: updated.user.fullName, isPublic: updated.isPublic },
    });

    return updated;
  }

  static async assignMember(
    input: AssignMemberTrainerInput,
    actor: { id: string; role: UserRole }
  ) {
    const member = await prisma.member.findUnique({
      where: { id: input.memberId },
      select: { id: true, memberCode: true },
    });
    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    if (input.trainerId) {
      const trainer = await prisma.trainer.findFirst({
        where: { id: input.trainerId, isActive: true },
        select: { id: true },
      });
      if (!trainer) {
        throw AppError.badRequest('Selected trainer is unavailable.');
      }
    }

    const updated = await prisma.member.update({
      where: { id: input.memberId },
      data: { trainerId: input.trainerId },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        trainerId: true,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBER_TRAINER_ASSIGNED',
      entityType: 'Member',
      entityId: updated.id,
      metadata: { memberCode: updated.memberCode, trainerId: input.trainerId },
    });

    return updated;
  }
}
