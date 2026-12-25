import Link from 'next/link';
import { formatINR } from '@/lib/format';

export default function HomePage() {
  const sampleStats = [
    { label: 'Currency & Locale', value: 'INR (₹) · Asia/Kolkata' },
    { label: 'Database Tables', value: '17 Normalized + RLS' },
    { label: 'Sample Format Check', value: formatINR(124500) },
  ];

  return (
    <main className="min-h-screen p-6 lg:p-10 bg-[#FAFAFA]">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">LibraryOS Platform</h1>
            <p className="text-sm text-slate-500 mt-1">
              Multi-Library Management &amp; Financial Intelligence SaaS
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Unified Sign In / Login
            </Link>
            <Link
              href="/admin"
              className="px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-sm font-semibold text-blue-700 hover:bg-blue-100"
            >
              Mobile Admin Console
            </Link>
            <Link
              href="/api/health"
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              API Health
            </Link>
          </div>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {sampleStats.map((item) => (
            <div key={item.label} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="text-xs text-slate-500">{item.label}</div>
              <div className="text-lg font-bold text-slate-900 mt-1">{item.value}</div>
            </div>
          ))}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm text-sm text-slate-600 space-y-2">
          <h2 className="text-base font-bold text-slate-900">Quick Setup</h2>
          <p>1. Copy <code>.env.example</code> to <code>.env.local</code> and add your Supabase project keys.</p>
          <p>2. Run <code>supabase/migrations/001_initial_schema.sql</code> in the Supabase SQL Editor.</p>
          <p>3. Create your initial Owner account in Supabase Auth, then run <code>002_bootstrap_owner.sql</code>.</p>
        </section>
      </div>
    </main>
  );
}
