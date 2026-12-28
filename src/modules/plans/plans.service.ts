import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AuditService } from '../audit/audit.service';
import type { CreatePlanInput, UpdatePlanInput } from './plans.schema';

function serializePlan(plan: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  durationType: string;
  durationDays: number;
  price: Prisma.Decimal;
  benefits: string[];
  isPublic: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...plan,
    price: Number(plan.price),
  };
}

export class PlansService {
  static async list(includeInactive = true) {
    const plans = await prisma.membershipPlan.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }],
    });

    return plans.map(serializePlan);
  }

  static async create(
    input: CreatePlanInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const plan = await prisma.membershipPlan.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
        durationType: input.durationType,
        durationDays: input.durationDays,
        price: new Prisma.Decimal(input.price.toFixed(2)),
        benefits: input.benefits,
        isPublic: input.isPublic,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'PLAN_CREATED',
      entityType: 'MembershipPlan',
      entityId: plan.id,
      metadata: { name: plan.name, slug: plan.slug, price: Number(plan.price) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializePlan(plan);
  }

  static async update(
    id: string,
    input: UpdatePlanInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const plan = await prisma.membershipPlan.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.durationType !== undefined ? { durationType: input.durationType } : {}),
        ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
        ...(input.price !== undefined ? { price: new Prisma.Decimal(input.price.toFixed(2)) } : {}),
        ...(input.benefits !== undefined ? { benefits: input.benefits } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'PLAN_UPDATED',
      entityType: 'MembershipPlan',
      entityId: plan.id,
      metadata: { name: plan.name, price: Number(plan.price), isActive: plan.isActive },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return serializePlan(plan);
  }
}
