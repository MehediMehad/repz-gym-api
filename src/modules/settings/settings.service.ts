import { UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AuditService } from '../audit/audit.service';
import type { UpdateGymSettingsInput, UpdatePaymentSettingsInput } from './settings.schema';

export class SettingsService {
  static async getGymSettings() {
    const settings = await prisma.gymSettings.findUnique({
      where: { singletonKey: 'DEFAULT' },
    });

    return (
      settings ?? {
        singletonKey: 'DEFAULT',
        name: 'Repz Gym',
        tagline: null,
        description: null,
        phone: null,
        whatsapp: null,
        email: null,
        address: null,
        mapUrl: null,
        logoUrl: null,
        openHours: '6:00 AM - 10:30 PM',
      }
    );
  }

  static async updateGymSettings(
    input: UpdateGymSettingsInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const updated = await prisma.gymSettings.upsert({
      where: { singletonKey: 'DEFAULT' },
      update: input,
      create: {
        singletonKey: 'DEFAULT',
        ...input,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'GYM_SETTINGS_UPDATED',
      entityType: 'GymSettings',
      entityId: updated.id,
      metadata: { name: updated.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  static async getPaymentSettings() {
    const settings = await prisma.paymentSettings.findUnique({
      where: { singletonKey: 'DEFAULT' },
    });

    return (
      settings ?? {
        singletonKey: 'DEFAULT',
        bkashNumber: null,
        bkashLabel: 'Personal (Send Money)',
        nagadNumber: null,
        nagadLabel: 'Personal (Send Money)',
        instructionsBn: null,
        instructionsEn: null,
      }
    );
  }

  static async updatePaymentSettings(
    input: UpdatePaymentSettingsInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const updated = await prisma.paymentSettings.upsert({
      where: { singletonKey: 'DEFAULT' },
      update: input,
      create: {
        singletonKey: 'DEFAULT',
        ...input,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'PAYMENT_SETTINGS_UPDATED',
      entityType: 'PaymentSettings',
      entityId: updated.id,
      metadata: {
        bkashConfigured: Boolean(updated.bkashNumber),
        nagadConfigured: Boolean(updated.nagadNumber),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }
}
