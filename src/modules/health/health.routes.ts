import { Router } from 'express';
import { HealthController } from './health.controller';

const router = Router();

router.get('/', HealthController.checkServer);
router.get('/db', HealthController.checkDatabase);

export const healthRoutes = router;
