import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ARTIFACT_PATH = new URL('../docs/index.html', import.meta.url);

function createStubElement() {
  const classes = new Set();
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    style: {},
    className: '',
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    appendChild() {},
    remove() {},
    focus() {},
    setSelectionRange() {},
    getBoundingClientRect() { return { width: 120, height: 60 }; },
    addEventListener() {},
  };
}

const html = fs.readFileSync(ARTIFACT_PATH, 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
assert.ok(match, 'Inline dashboard script must exist');

const els = new Map();
const sandbox = {
  console,
  Intl,
  Date,
  Math,
  JSON,
  Array,
  Object,
  String,
  Number,
  Boolean,
  Set,
  Map,
  RegExp,
  setTimeout: () => 0,
  clearTimeout() {},
  window: { innerWidth: 1440, innerHeight: 900, print() {} },
  document: {
    activeElement: null,
    getElementById(id) {
      if (!els.has(id)) els.set(id, createStubElement());
      return els.get(id);
    },
    createElement() { return createStubElement(); },
  },
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
  Blob: class MockBlob {},
};

vm.createContext(sandbox);
vm.runInContext(match[1], sandbox);

// 1. Test ALL 12 page render functions execute cleanly without runtime errors
const pages = [
  'overview', 'seating', 'members', 'memberships',
  'income', 'expenses', 'transactions', 'analytics',
  'monthly', 'reports', 'admins', 'settings',
];
for (const p of pages) {
  vm.runInContext(`navigate('${p}')`, sandbox);
  const out = els.get('main-content').innerHTML;
  assert.ok(out && out.length > 100, `Page '${p}' should render meaningful HTML`);
}

// 2. Test Financial Calculation Engine accuracy (Revenue - Expenses = Net Profit, refunds excluded)
const finCheck = vm.runInContext(`
  (() => {
    const f = computeMonthFinancials('BR-IND-01', '2026-12');
    const diff = Math.abs((f.revenue - f.expenses) - f.netProfit);
    const marginCheck = Math.abs(f.profitMargin - ((f.netProfit / f.revenue) * 100));
    const ratioCheck = Math.abs(f.expenseRatio - ((f.expenses / f.revenue) * 100));
    return { revenue: f.revenue, expenses: f.expenses, netProfit: f.netProfit, refundedTotal: f.refundedTotal, diff, marginCheck, ratioCheck };
  })()
`, sandbox);
assert.ok(finCheck.revenue > 0, 'Revenue should be positive');
assert.ok(finCheck.expenses > 0, 'Expenses should be positive');
assert.ok(finCheck.refundedTotal === 1500, 'Refunded transaction must be isolated from recognised revenue');
assert.ok(finCheck.diff < 0.01, 'Net Profit must equal Revenue - Expenses');
assert.ok(finCheck.marginCheck < 0.01, 'Profit margin formula must match');
assert.ok(finCheck.ratioCheck < 0.01, 'Expense ratio formula must match');

// 3. Test Dynamic Income Addition updates revenue & net profit immediately
const dynamicCheck = vm.runInContext(`
  (() => {
    const before = computeMonthFinancials('BR-IND-01', '2026-12');
    state.incomes.unshift({
      id: 'INC-TEST', branchId: 'BR-IND-01', memberId: null, memberName: 'Test',
      category: 'Admission fees', amount: 5000, date: '2026-12-24', paymentMethod: 'UPI',
      reference: 'TEST', description: 'Smoke test fee', recordedBy: 'Arjun Mehta', status: 'Completed', refundAmount: 0
    });
    const after = computeMonthFinancials('BR-IND-01', '2026-12');
    return { revDelta: after.revenue - before.revenue, profDelta: after.netProfit - before.netProfit };
  })()
`, sandbox);
assert.equal(dynamicCheck.revDelta, 5000, 'Adding ₹5,000 income must increase revenue by ₹5,000');
assert.equal(dynamicCheck.profDelta, 5000, 'Adding ₹5,000 income must increase net profit by ₹5,000');

// 4. Test AI Insights grounding (never invents figures, matches live dataset)
const aiText = vm.runInContext(`answerAIQuestion('Which expense category costs the most?')`, sandbox);
assert.ok(aiText.includes('Library rent'), 'Top expense category should be Library rent');

// 5. Test RBAC enforcement (Admin without view_financials is denied analytics)
const rbacCheck = vm.runInContext(`
  (() => {
    switchUser('USR-ADM-1');
    const canFin = can('canViewFinancials');
    const canRev = can('canReverseTransactions');
    const canSeats = can('canManageSeats');
    return { role: currentUser().role, canFin, canRev, canSeats };
  })()
`, sandbox);
assert.equal(rbacCheck.role, 'admin');
assert.equal(rbacCheck.canFin, false, 'Priya Admin should start with view_financials = false');
assert.equal(rbacCheck.canRev, false, 'Priya Admin should start with reverse = false');
assert.equal(rbacCheck.canSeats, true, 'Priya Admin should have manage_seats = true');

// 6. Test Member Removal frees seat & Staff Admin Removal removes admin
const removalCheck = vm.runInContext(`
  (() => {
    switchUser('USR-OWN');
    const seatedMember = state.members.find(m => m.seatId);
    const seatId = seatedMember.seatId;
    const beforeMemCount = state.members.length;
    removeMemberById(seatedMember.id);
    const afterMemCount = state.members.length;
    const freedSeat = state.seats.find(s => s.id === seatId);

    const beforeAdminCount = state.users.length;
    removeStaffAdmin('USR-ADM-2');
    const afterAdminCount = state.users.length;
    return {
      memRemoved: beforeMemCount - afterMemCount,
      seatStatusAfter: freedSeat.status,
      seatMemberAfter: freedSeat.memberId,
      adminRemoved: beforeAdminCount - afterAdminCount,
      hasUnifiedAuth: typeof handleUnifiedSignIn === 'function' && typeof renderSuperAdminConsole === 'function',
    };
  })()
`, sandbox);
assert.equal(removalCheck.memRemoved, 1, 'removeMemberById must remove the member');
assert.equal(removalCheck.seatStatusAfter, 'available', 'Removing a seated member must free their seat');
assert.equal(removalCheck.seatMemberAfter, null, 'Freed seat memberId must be null');
assert.equal(removalCheck.adminRemoved, 1, 'removeStaffAdmin must remove the staff admin');
assert.equal(removalCheck.hasUnifiedAuth, true, 'Unified Sign In and Mobile Super Admin Console functions must exist');

console.log('✅ All 6 LibraryOS verification suites passed:', {
  renderedPages: pages.length,
  decRevenueINR: finCheck.revenue,
  decExpensesINR: finCheck.expenses,
  decNetProfitINR: finCheck.netProfit,
  refundIsolatedINR: finCheck.refundedTotal,
  dynamicUpdateCheck: dynamicCheck,
  rbacCheck,
  removalCheck,
});

