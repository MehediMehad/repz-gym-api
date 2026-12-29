import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { AuditService } from '../audit/audit.service';
import type {
  AssignWorkoutInput,
  CreateWorkoutPlanInput,
  UpdateWorkoutPlanInput,
} from './workouts.schema';

export class WorkoutsService {
  static async list() {
    const items = await prisma.workoutPlan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        createdByTrainer: {
          select: { id: true, user: { select: { fullName: true } } },
        },
        _count: {
          select: { assignments: { where: { isActive: true } } },
        },
      },
    });

    return items.map((plan) => ({
      id: plan.id,
      title: plan.title,
      goal: plan.goal,
      difficulty: plan.difficulty,
      description: plan.description,
      days: plan.days,
      isActive: plan.isActive,
      createdBy: plan.createdByTrainer ? plan.createdByTrainer.user.fullName : 'Admin',
      activeAssignments: plan._count.assignments,
      createdAt: plan.createdAt,
    }));
  }

  static async create(input: CreateWorkoutPlanInput, actor: { id: string; role: UserRole }) {
    const trainer =
      actor.role === UserRole.TRAINER
        ? await prisma.trainer.findUnique({ where: { userId: actor.id }, select: { id: true } })
        : null;

    const plan = await prisma.workoutPlan.create({
      data: {
        title: input.title,
        goal: input.goal ?? null,
        difficulty: input.difficulty ?? null,
        description: input.description ?? null,
        days: input.days as Prisma.InputJsonValue,
        createdByTrainerId: trainer?.id ?? null,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'WORKOUT_PLAN_CREATED',
      entityType: 'WorkoutPlan',
      entityId: plan.id,
      metadata: { title: plan.title },
    });

    return plan;
  }

  static async update(
    id: string,
    input: UpdateWorkoutPlanInput,
    actor: { id: string; role: UserRole }
  ) {
    const existing = await prisma.workoutPlan.findUnique({ where: { id } });
    if (!existing) {
      throw AppError.notFound('Workout plan not found.');
    }

    if (actor.role === UserRole.TRAINER) {
      const trainer = await prisma.trainer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!trainer || existing.createdByTrainerId !== trainer.id) {
        throw AppError.forbidden('You can only edit workout plans you created.');
      }
    }

    return prisma.workoutPlan.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.goal !== undefined ? { goal: input.goal } : {}),
        ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.days !== undefined ? { days: input.days as Prisma.InputJsonValue } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  }

  static async assign(input: AssignWorkoutInput, actor: { id: string; role: UserRole }) {
    const member = await prisma.member.findUnique({
      where: { id: input.memberId },
      select: { id: true, memberCode: true, trainerId: true },
    });
    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    let trainerId: string | null = null;
    if (actor.role === UserRole.TRAINER) {
      const trainer = await prisma.trainer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!trainer || member.trainerId !== trainer.id) {
        throw AppError.forbidden('You can only assign workout plans to your assigned members.');
      }
      trainerId = trainer.id;
    }

    const plan = await prisma.workoutPlan.findFirst({
      where: { id: input.workoutPlanId, isActive: true },
      select: { id: true, title: true },
    });
    if (!plan) {
      throw AppError.badRequest('Selected workout plan is unavailable.');
    }

    const assignment = await prisma.$transaction(async (tx) => {
      await tx.memberWorkoutPlan.updateMany({
        where: { memberId: member.id, isActive: true },
        data: { isActive: false, endDate: new Date() },
      });

      return tx.memberWorkoutPlan.create({
        data: {
          memberId: member.id,
          workoutPlanId: plan.id,
          assignedByTrainerId: trainerId,
          notes: input.notes ?? null,
          isActive: true,
        },
      });
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'WORKOUT_PLAN_ASSIGNED',
      entityType: 'MemberWorkoutPlan',
      entityId: assignment.id,
      metadata: { memberCode: member.memberCode, planTitle: plan.title },
    });

    return assignment;
  }
}
