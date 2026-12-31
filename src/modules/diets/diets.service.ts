import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { AuditService } from '../audit/audit.service';
import type { AssignDietInput, CreateDietPlanInput, UpdateDietPlanInput } from './diets.schema';

export class DietsService {
  static async list() {
    const items = await prisma.dietPlan.findMany({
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
      dailyCalories: plan.dailyCalories,
      waterLiters: plan.waterLiters !== null ? Number(plan.waterLiters) : null,
      description: plan.description,
      meals: plan.meals,
      isActive: plan.isActive,
      createdBy: plan.createdByTrainer ? plan.createdByTrainer.user.fullName : 'Admin',
      activeAssignments: plan._count.assignments,
      createdAt: plan.createdAt,
    }));
  }

  static async create(input: CreateDietPlanInput, actor: { id: string; role: UserRole }) {
    const trainer =
      actor.role === UserRole.TRAINER
        ? await prisma.trainer.findUnique({ where: { userId: actor.id }, select: { id: true } })
        : null;

    const plan = await prisma.dietPlan.create({
      data: {
        title: input.title,
        goal: input.goal ?? null,
        dailyCalories: input.dailyCalories ?? null,
        waterLiters:
          input.waterLiters != null ? new Prisma.Decimal(input.waterLiters.toFixed(1)) : null,
        description: input.description ?? null,
        meals: input.meals as Prisma.InputJsonValue,
        createdByTrainerId: trainer?.id ?? null,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'DIET_PLAN_CREATED',
      entityType: 'DietPlan',
      entityId: plan.id,
      metadata: { title: plan.title },
    });

    return {
      ...plan,
      waterLiters: plan.waterLiters !== null ? Number(plan.waterLiters) : null,
    };
  }

  static async update(
    id: string,
    input: UpdateDietPlanInput,
    actor: { id: string; role: UserRole }
  ) {
    const existing = await prisma.dietPlan.findUnique({ where: { id } });
    if (!existing) {
      throw AppError.notFound('Diet plan not found.');
    }

    if (actor.role === UserRole.TRAINER) {
      const trainer = await prisma.trainer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!trainer || existing.createdByTrainerId !== trainer.id) {
        throw AppError.forbidden('You can only edit diet plans you created.');
      }
    }

    const updated = await prisma.dietPlan.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.goal !== undefined ? { goal: input.goal } : {}),
        ...(input.dailyCalories !== undefined ? { dailyCalories: input.dailyCalories } : {}),
        ...(input.waterLiters !== undefined
          ? {
              waterLiters:
                input.waterLiters != null ? new Prisma.Decimal(input.waterLiters.toFixed(1)) : null,
            }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.meals !== undefined ? { meals: input.meals as Prisma.InputJsonValue } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    return {
      ...updated,
      waterLiters: updated.waterLiters !== null ? Number(updated.waterLiters) : null,
    };
  }

  static async assign(input: AssignDietInput, actor: { id: string; role: UserRole }) {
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
        throw AppError.forbidden('You can only assign diet plans to your assigned members.');
      }
      trainerId = trainer.id;
    }

    const plan = await prisma.dietPlan.findFirst({
      where: { id: input.dietPlanId, isActive: true },
      select: { id: true, title: true },
    });
    if (!plan) {
      throw AppError.badRequest('Selected diet plan is unavailable.');
    }

    const assignment = await prisma.$transaction(async (tx) => {
      await tx.memberDietPlan.updateMany({
        where: { memberId: member.id, isActive: true },
        data: { isActive: false, endDate: new Date() },
      });

      return tx.memberDietPlan.create({
        data: {
          memberId: member.id,
          dietPlanId: plan.id,
          assignedByTrainerId: trainerId,
          notes: input.notes ?? null,
          isActive: true,
        },
      });
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'DIET_PLAN_ASSIGNED',
      entityType: 'MemberDietPlan',
      entityId: assignment.id,
      metadata: { memberCode: member.memberCode, planTitle: plan.title },
    });

    return assignment;
  }

  static async getMemberActiveDiet(userId: string) {
    const member = await prisma.member.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!member) {
      throw AppError.notFound('Member profile not found.');
    }

    const assignment = await prisma.memberDietPlan.findFirst({
      where: { memberId: member.id, isActive: true },
      orderBy: { createdAt: 'desc' },
      include: {
        dietPlan: true,
        assignedByTrainer: { select: { user: { select: { fullName: true } } } },
      },
    });

    if (!assignment) return null;

    return {
      id: assignment.id,
      notes: assignment.notes,
      startDate: assignment.startDate,
      assignedBy: assignment.assignedByTrainer?.user.fullName ?? 'Repz Gym Admin',
      plan: {
        id: assignment.dietPlan.id,
        title: assignment.dietPlan.title,
        goal: assignment.dietPlan.goal,
        dailyCalories: assignment.dietPlan.dailyCalories,
        waterLiters:
          assignment.dietPlan.waterLiters !== null ? Number(assignment.dietPlan.waterLiters) : null,
        description: assignment.dietPlan.description,
        meals: assignment.dietPlan.meals,
      },
    };
  }
}
