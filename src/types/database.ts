export type RoleKey = 'owner' | 'admin';
export type GenderSection = 'Boys' | 'Girls';
export type SeatStatus = 'available' | 'occupied' | 'reserved' | 'maintenance';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank transfer' | 'Other';
export type IncomeCategory =
  | 'Membership fees'
  | 'Admission fees'
  | 'Seat booking fees'
  | 'Renewal fees'
  | 'Late fees'
  | 'Other income';
export type ExpenseCategory =
  | 'Library rent'
  | 'Electricity'
  | 'Water'
  | 'Internet'
  | 'Staff salaries'
  | 'Cleaning'
  | 'Security'
  | 'Maintenance'
  | 'Furniture'
  | 'Stationery'
  | 'Equipment'
  | 'Miscellaneous';

export type PermissionKey =
  | 'view_financials'
  | 'edit_transactions'
  | 'reverse_transactions'
  | 'manage_seats'
  | 'manage_members'
  | 'export_reports'
  | 'manage_settings';

export interface UserProfile {
  id: string;
  library_id: string;
  branch_id: string | null;
  role_key: RoleKey;
  full_name: string;
  email: string;
  permission_overrides: Partial<Record<PermissionKey, boolean>>;
  is_active: boolean;
}

export interface IncomeRecord {
  id: string;
  amount: number;
  category: IncomeCategory;
  transaction_date: string;
  status: 'completed' | 'refunded' | 'reversed' | 'cancelled';
}

export interface ExpenseRecord {
  id: string;
  amount: number;
  category: ExpenseCategory;
  expense_date: string;
  status: 'completed' | 'reversed';
}

export interface SubscriptionDueRecord {
  amount_invoiced: number;
  amount_paid: number;
  status: 'active' | 'expired' | 'cancelled' | 'renewed';
}

export interface FinancialSummary {
  recognisedRevenue: number;
  recordedExpenses: number;
  netProfit: number;
  profitMarginPct: number;
  expenseRatioPct: number;
  refundedTotal: number;
  cancelledTotal: number;
  totalInvoiced: number;
  totalReceived: number;
  outstandingPayments: number;
  revenueByCategory: Record<string, number>;
  expensesByCategory: Record<string, number>;
}
