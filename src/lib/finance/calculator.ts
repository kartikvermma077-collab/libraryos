import type {
  ExpenseRecord,
  FinancialSummary,
  IncomeRecord,
  SubscriptionDueRecord,
} from '@/types/database';

/**
 * LibraryOS Financial Calculation Engine (Single Source of Truth)
 *
 * Accounting Policy (Cash Basis default):
 * - Recognised Revenue = sum of income_transactions where status === 'completed'.
 *   Refunded, reversed, and cancelled entries are tracked separately to prevent
 *   double-counting or distorting realised earnings.
 * - Recorded Expenses  = sum of expense_transactions where status === 'completed'.
 * - Net Profit         = Recognised Revenue - Recorded Expenses.
 * - Profit Margin (%)  = (Net Profit / Recognised Revenue) * 100  (0 when revenue is 0).
 * - Expense Ratio (%)  = (Recorded Expenses / Recognised Revenue) * 100 (0 when revenue is 0).
 * - Outstanding Dues   = sum(max(0, amount_invoiced - amount_paid)) across non-cancelled subscriptions.
 */
export function calculateFinancialSummary(params: {
  incomes: IncomeRecord[];
  expenses: ExpenseRecord[];
  subscriptions?: SubscriptionDueRecord[];
  refundAmounts?: number[];
}): FinancialSummary {
  const { incomes, expenses, subscriptions = [], refundAmounts = [] } = params;

  const revenueByCategory: Record<string, number> = {};
  const expensesByCategory: Record<string, number> = {};

  let recognisedRevenue = 0;
  let refundedFromTx = 0;
  let cancelledTotal = 0;

  for (const inc of incomes) {
    const amt = Number(inc.amount) || 0;
    if (inc.status === 'completed') {
      recognisedRevenue += amt;
      revenueByCategory[inc.category] = (revenueByCategory[inc.category] || 0) + amt;
    } else if (inc.status === 'refunded') {
      refundedFromTx += amt;
    } else if (inc.status === 'cancelled' || inc.status === 'reversed') {
      cancelledTotal += amt;
    }
  }

  let recordedExpenses = 0;
  for (const exp of expenses) {
    const amt = Number(exp.amount) || 0;
    if (exp.status === 'completed') {
      recordedExpenses += amt;
      expensesByCategory[exp.category] = (expensesByCategory[exp.category] || 0) + amt;
    }
  }

  const explicitRefunds = refundAmounts.reduce((sum, r) => sum + (Number(r) || 0), 0);
  const refundedTotal = explicitRefunds > 0 ? explicitRefunds : refundedFromTx;

  let totalInvoiced = 0;
  let totalReceived = 0;
  let outstandingPayments = 0;
  for (const sub of subscriptions) {
    if (sub.status === 'cancelled') continue;
    const inv = Math.max(0, Number(sub.amount_invoiced) || 0);
    const rec = Math.max(0, Number(sub.amount_paid) || 0);
    totalInvoiced += inv;
    totalReceived += rec;
    outstandingPayments += Math.max(0, inv - rec);
  }

  const netProfit = recognisedRevenue - recordedExpenses;
  const profitMarginPct = recognisedRevenue > 0 ? (netProfit / recognisedRevenue) * 100 : 0;
  const expenseRatioPct = recognisedRevenue > 0 ? (recordedExpenses / recognisedRevenue) * 100 : 0;

  return {
    recognisedRevenue: round2(recognisedRevenue),
    recordedExpenses: round2(recordedExpenses),
    netProfit: round2(netProfit),
    profitMarginPct: round2(profitMarginPct),
    expenseRatioPct: round2(expenseRatioPct),
    refundedTotal: round2(refundedTotal),
    cancelledTotal: round2(cancelledTotal),
    totalInvoiced: round2(totalInvoiced),
    totalReceived: round2(totalReceived),
    outstandingPayments: round2(outstandingPayments),
    revenueByCategory,
    expensesByCategory,
  };
}

export function percentageChange(current: number, previous: number): number {
  if (!Number.isFinite(previous) || previous === 0) {
    return current === 0 ? 0 : 100;
  }
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
