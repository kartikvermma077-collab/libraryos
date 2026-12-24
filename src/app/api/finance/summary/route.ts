import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { calculateFinancialSummary } from '@/lib/finance/calculator';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authErr } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: canView } = await supabase.rpc('has_permission', { p_key: 'view_financials' });
    if (!canView) {
      return NextResponse.json({ error: 'Forbidden: missing view_financials permission' }, { status: 403 });
    }

    const month = request.nextUrl.searchParams.get('month');
    const branchId = request.nextUrl.searchParams.get('branchId');
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: 'Invalid month query param (expected YYYY-MM)' }, { status: 400 });
    }

    const startDate = `${month}-01`;
    const [yr, mo] = month.split('-').map(Number);
    const endDate = new Date(Date.UTC(yr, mo, 0)).toISOString().slice(0, 10);

    let incQuery = supabase
      .from('income_transactions')
      .select('id, amount, category, transaction_date, status')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);
    let expQuery = supabase
      .from('expense_transactions')
      .select('id, amount, category, expense_date, status')
      .gte('expense_date', startDate)
      .lte('expense_date', endDate);
    let subQuery = supabase
      .from('membership_subscriptions')
      .select('amount_invoiced, amount_paid, status');

    if (branchId) {
      incQuery = incQuery.eq('branch_id', branchId);
      expQuery = expQuery.eq('branch_id', branchId);
      subQuery = subQuery.eq('branch_id', branchId);
    }

    const [incRes, expRes, subRes] = await Promise.all([incQuery, expQuery, subQuery]);
    if (incRes.error) return NextResponse.json({ error: incRes.error.message }, { status: 500 });
    if (expRes.error) return NextResponse.json({ error: expRes.error.message }, { status: 500 });
    if (subRes.error) return NextResponse.json({ error: subRes.error.message }, { status: 500 });

    const summary = calculateFinancialSummary({
      incomes: incRes.data ?? [],
      expenses: expRes.data ?? [],
      subscriptions: subRes.data ?? [],
    });

    return NextResponse.json({ month, branchId, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
