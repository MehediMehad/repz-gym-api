import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import type { UpdateTrainerSelfProfileInput } from './trainer-portal.schema';

export class TrainerPortalService {
  private static async getOwnTrainer(userId: string) {
    const trainer = await prisma.trainer.findUnique({
      where: { userId },
      include: {
        user: { select: { fullName: true, email: true, phone: true } },
      },
    });
    if (!trainer) {
      throw AppError.notFound('Trainer profile not found for this account.');
    }
    return trainer;
  }

  static async getDashboard(userId: string) {
    const trainer = await this.getOwnTrainer(userId);

    const members = await prisma.member.findMany({
      where: { trainerId: trainer.id },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        phone: true,
        status: true,
        lastCheckInAt: true,
        workoutPlans: {
          where: { isActive: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
          include: {
            workoutPlan: { select: { id: true, title: true, goal: true, difficulty: true } },
          },
        },
      },
    });

    return {
      trainer: {
        id: trainer.id,
        fullName: trainer.user.fullName,
        email: trainer.user.email,
        phone: trainer.user.phone,
        specialization: trainer.specialization,
        bio: trainer.bio,
        experienceYrs: trainer.experienceYrs,
        schedule: trainer.schedule,
      },
      members: members.map((m) => ({
        id: m.id,
        memberCode: m.memberCode,
        fullName: m.fullName,
        phone: m.phone,
        status: m.status,
        lastCheckInAt: m.lastCheckInAt,
        activeWorkout: m.workoutPlans[0]
          ? {
              assignmentId: m.workoutPlans[0].id,
              planId: m.workoutPlans[0].workoutPlan.id,
              title: m.workoutPlans[0].workoutPlan.title,
              goal: m.workoutPlans[0].workoutPlan.goal,
              notes: m.workoutPlans[0].notes,
            }
          : null,
      })),
    };
  }

  static async updateMemberNote(userId: string, memberId: string, notes: string) {
    const trainer = await this.getOwnTrainer(userId);

    const member = await prisma.member.findFirst({
      where: { id: memberId, trainerId: trainer.id },
      select: { id: true },
    });
    if (!member) {
      throw AppError.notFound('Assigned member not found.');
    }

    const activeAssignment = await prisma.memberWorkoutPlan.findFirst({
      where: { memberId: member.id, isActive: true },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    if (!activeAssignment) {
      throw AppError.badRequest('Assign a workout plan to this member before adding notes.');
    }

    return prisma.memberWorkoutPlan.update({
      where: { id: activeAssignment.id },
      data: { notes },
      select: { id: true, notes: true, updatedAt: true },
    });
  }

  static async updateProfile(userId: string, input: UpdateTrainerSelfProfileInput) {
    const trainer = await this.getOwnTrainer(userId);

    const updated = await prisma.$transaction(async (tx) => {
      if (input.fullName !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { fullName: input.fullName },
        });
      }

      return tx.trainer.update({
        where: { id: trainer.id },
        data: {
          ...(input.specialization !== undefined ? { specialization: input.specialization } : {}),
          ...(input.bio !== undefined ? { bio: input.bio } : {}),
          ...(input.experienceYrs !== undefined ? { experienceYrs: input.experienceYrs } : {}),
        },
        include: {
          user: { select: { fullName: true, email: true, phone: true } },
        },
      });
    });

    return {
      id: updated.id,
      fullName: updated.user.fullName,
      email: updated.user.email,
      phone: updated.user.phone,
      specialization: updated.specialization,
      bio: updated.bio,
      experienceYrs: updated.experienceYrs,
      schedule: updated.schedule,
    };
  }
}
