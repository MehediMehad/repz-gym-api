import { ExpenseCategory } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { ExpensesService } from './expenses.service';

const validCategories = new Set<string>(Object.values(ExpenseCategory));

export class ExpensesController {
  static list = asyncHandler(async (req: Request, res: Response) => {
    const catRaw =
      typeof req.query.category === 'string' ? req.query.category.toUpperCase() : undefined;
    const category =
      catRaw && validCategories.has(catRaw) ? (catRaw as ExpenseCategory) : undefined;
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;

    const data = await ExpensesService.list({ category, month });
    return ApiResponse.success(res, data, 'Expenses retrieved');
  });

  static create = asyncHandler(async (req: Request, res: Response) => {
    const expense = await ExpensesService.create(req.body, req.user!);
    return ApiResponse.success(res, { expense }, 'Expense recorded', 201);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const expense = await ExpensesService.update(String(req.params.id), req.body, req.user!);
    return ApiResponse.success(res, { expense }, 'Expense updated');
  });

  static remove = asyncHandler(async (req: Request, res: Response) => {
    await ExpensesService.remove(String(req.params.id), req.user!);
    return ApiResponse.success(res, null, 'Expense deleted');
  });
}
