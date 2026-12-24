import { z } from 'zod';

export const genderSectionSchema = z.enum(['Boys', 'Girls']);
export const paymentMethodSchema = z.enum(['Cash', 'UPI', 'Bank transfer', 'Other']);

export const incomeCategorySchema = z.enum([
  'Membership fees',
  'Admission fees',
  'Seat booking fees',
  'Renewal fees',
  'Late fees',
  'Other income',
]);

export const expenseCategorySchema = z.enum([
  'Library rent',
  'Electricity',
  'Water',
  'Internet',
  'Staff salaries',
  'Cleaning',
  'Security',
  'Maintenance',
  'Furniture',
  'Stationery',
  'Equipment',
  'Miscellaneous',
]);

export const createMemberSchema = z.object({
  branch_id: z.string().uuid(),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^[+0-9\s-]{8,18}$/, 'Invalid contact number'),
  email: z.string().email().optional().or(z.literal('')),
  gender: genderSectionSchema,
  plan_id: z.string().uuid(),
  seat_id: z.string().uuid().optional().nullable(),
  joining_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const allocateSeatSchema = z.object({
  branch_id: z.string().uuid(),
  seat_id: z.string().uuid(),
  member_id: z.string().uuid(),
  notes: z.string().max(240).optional(),
});

export const createIncomeSchema = z.object({
  branch_id: z.string().uuid(),
  member_id: z.string().uuid().optional().nullable(),
  category: incomeCategorySchema,
  amount: z.number().positive().max(10_000_000),
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_method: paymentMethodSchema,
  payment_reference: z.string().max(100).optional(),
  description: z.string().trim().min(2).max(250),
});

export const createExpenseSchema = z.object({
  branch_id: z.string().uuid(),
  category: expenseCategorySchema,
  amount: z.number().positive().max(10_000_000),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_method: paymentMethodSchema,
  vendor_name: z.string().max(120).optional(),
  description: z.string().trim().min(2).max(250),
});

export const reverseTransactionSchema = z.object({
  transaction_id: z.string().uuid(),
  reason: z.string().trim().min(5).max(300),
});

export const createPlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  duration_days: z.number().int().min(1).max(730),
  price: z.number().min(0),
  renewal_fee: z.number().min(0),
  late_fee_per_day: z.number().min(0).default(0),
  grace_period_days: z.number().int().min(0).max(60).default(5),
});
