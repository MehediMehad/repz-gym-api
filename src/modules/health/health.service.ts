import { pingDatabase, DatabasePingResult } from '../../config/database';
import { env } from '../../config/env';

export interface ServerHealthStatus {
  service: string;
  version: string;
  status: 'ok';
  environment: string;
  uptimeSeconds: number;
  nodeVersion: string;
}

export class HealthService {
  static getServerHealth(): ServerHealthStatus {
    return {
      service: 'repz-gym-backend',
      version: '1.0.0',
      status: 'ok',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
    };
  }

  static async getDatabaseHealth(): Promise<DatabasePingResult> {
    return pingDatabase();
  }
}
