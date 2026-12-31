import { MemberExpenseCategory } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { MemberExpensesService } from './member-expenses.service';

const validCategories = new Set<string>(Object.values(MemberExpenseCategory));

export class MemberExpensesController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const catRaw =
      typeof req.query.category === 'string' ? req.query.category.toUpperCase() : undefined;
    const category =
      catRaw && validCategories.has(catRaw) ? (catRaw as MemberExpenseCategory) : undefined;
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;

    const data = await MemberExpensesService.list(req.user!.id, { category, month });
    return ApiResponse.success(res, data, 'Personal expenses retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const expense = await MemberExpensesService.create(req.user!.id, req.body);
    return ApiResponse.success(res, { expense }, 'Expense added', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const expense = await MemberExpensesService.update(
      req.user!.id,
      String(req.params.id),
      req.body
    );
    return ApiResponse.success(res, { expense }, 'Expense updated');
  });

  static remove = asyncHandler(async (req: Request, res: Response) => {
    const data = await MemberExpensesService.remove(req.user!.id, String(req.params.id));
    return ApiResponse.success(res, data, 'Expense deleted');
  });
}
