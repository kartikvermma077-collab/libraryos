'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

interface TenantWorkspace {
  members?: Array<{ id: string; name: string; phone?: string; email?: string; seatNo?: string }>;
  users?: Array<{ id: string; name: string; email?: string; phone?: string; role: string; branchScope?: string }>;
}

interface CloudTenant {
  tenantId: string;
  loginId: string;
  libraryName: string;
  ownerName: string;
  city: string;
  totalSeats: number;
  status: 'pending_approval' | 'active' | 'blocked' | 'rejected';
  expiryDate: string;
  workspace?: TenantWorkspace;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export default function MobileAdminPage() {
  const [adminId, setAdminId] = useState('admin');
  const [adminKey, setAdminKey] = useState('');
  const [keyHash, setKeyHash] = useState<string | null>(null);
  const [tenants, setTenants] = useState<CloudTenant[]>([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'libraries' | 'people'>('libraries');
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadTenants(hash: string, loginId?: string) {
    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: rpcErr } = await supabase.rpc('saas_admin_login', {
        p_key_hash: hash,
        p_login_id: loginId || null,
      });
      if (rpcErr || !data?.ok) {
        setError(data?.error || rpcErr?.message || 'Invalid Super Admin credentials.');
        setKeyHash(null);
        return;
      }
      setKeyHash(hash);
      setTenants(data.tenants || []);
      sessionStorage.setItem('libraryos_sa_key_hash', hash);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Supabase.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem('libraryos_sa_key_hash');
    if (saved) loadTenants(saved);
  }, []);

  async function handleAdminSignIn(e: React.FormEvent) {
    e.preventDefault();
    const h = await sha256Hex(adminKey.trim());
    await loadTenants(h, adminId.trim().toLowerCase());
  }

  async function updateStatus(tenantId: string, status: string) {
    if (!keyHash) return;
    const supabase = createSupabaseBrowserClient();
    const nextExpiry = status === 'active' ? new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) : null;
    await supabase.rpc('saas_admin_set_status', {
      p_key_hash: keyHash,
      p_tenant_id: tenantId,
      p_status: status,
      p_expiry_date: nextExpiry,
    });
    setStatusMsg(`Updated library status to ${status}.`);
    await loadTenants(keyHash);
  }

  async function removeTenant(tenantId: string, libName: string) {
    if (!keyHash || !confirm(`Permanently remove "${libName}" and all its members?`)) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.rpc('saas_admin_remove_tenant', { p_key_hash: keyHash, p_tenant_id: tenantId });
    setStatusMsg(`Permanently removed ${libName}.`);
    await loadTenants(keyHash);
  }

  async function removePerson(tenantId: string, kind: 'staff' | 'member', personId: string, name: string) {
    if (!keyHash || !confirm(`Permanently remove ${name}?`)) return;
    const supabase = createSupabaseBrowserClient();
    if (kind === 'staff') {
      await supabase.rpc('saas_admin_remove_staff', { p_key_hash: keyHash, p_tenant_id: tenantId, p_user_id: personId });
    } else {
      await supabase.rpc('saas_admin_remove_member', { p_key_hash: keyHash, p_tenant_id: tenantId, p_member_id: personId });
    }
    setStatusMsg(`Removed ${name}.`);
    await loadTenants(keyHash);
  }

  if (!keyHash) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-[#F8FAFC]">
        <form onSubmit={handleAdminSignIn} className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-base font-bold text-slate-900">Mobile Super Admin</h1>
            <Link href="/login" className="text-xs font-semibold text-blue-600 hover:underline">Back to Sign In</Link>
          </div>
          {error && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Login ID</label>
            <input value={adminId} onChange={(e) => setAdminId(e.target.value)} required className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Password / Control Key</label>
            <input type="password" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} required placeholder="••••••" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <button type="submit" disabled={loading} className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">
            {loading ? 'Verifying…' : 'Open Admin Console'}
          </button>
        </form>
      </main>
    );
  }

  const pending = tenants.filter((t) => t.status === 'pending_approval');
  const managed = tenants.filter((t) => t.status !== 'pending_approval');
  const q = search.trim().toLowerCase();

  const people = tenants.flatMap((t) => [
    { kind: 'owner' as const, label: 'Library Owner', id: t.tenantId, name: t.ownerName, contact: t.loginId, tenantId: t.tenantId, lib: t.libraryName },
    ...(t.workspace?.users || [])
      .filter((u) => u.role !== 'owner')
      .map((u) => ({ kind: 'staff' as const, label: 'Staff Admin', id: u.id, name: u.name, contact: u.email || u.phone || '', tenantId: t.tenantId, lib: t.libraryName })),
    ...(t.workspace?.members || []).map((m) => ({
      kind: 'member' as const,
      label: `Student (${m.seatNo || 'Unseated'})`,
      id: m.id,
      name: m.name,
      contact: m.phone || m.email || '',
      tenantId: t.tenantId,
      lib: t.libraryName,
    })),
  ]).filter((p) => !q || `${p.name} ${p.contact} ${p.lib} ${p.label}`.toLowerCase().includes(q));

  return (
    <main className="min-h-screen p-4 sm:p-6 bg-[#F8FAFC]">
      <div className="max-w-5xl mx-auto space-y-5">
        <header className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Mobile Super Admin Console</h1>
            <p className="text-xs text-slate-500">Approve libraries, manage access &amp; permanently remove anybody</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => loadTenants(keyHash)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold">Refresh</button>
            <button
              onClick={() => { sessionStorage.removeItem('libraryos_sa_key_hash'); setKeyHash(null); }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
            >
              Lock Console
            </button>
          </div>
        </header>

        {statusMsg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-800">{statusMsg}</div>}

        <div className="flex gap-2">
          <button
            onClick={() => setTab('libraries')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold ${tab === 'libraries' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
          >
            Libraries &amp; Approvals ({tenants.length})
          </button>
          <button
            onClick={() => setTab('people')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold ${tab === 'people' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
          >
            Remove Anybody ({people.length})
          </button>
        </div>

        {tab === 'libraries' ? (
          <div className="space-y-4">
            <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase text-amber-900">Pending Approvals ({pending.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pending.map((t) => (
                  <div key={t.tenantId} className="bg-white rounded-xl border border-amber-200 p-3 space-y-2">
                    <div className="font-bold text-sm">{t.libraryName}</div>
                    <div className="text-xs text-slate-600">{t.ownerName} · {t.loginId} · {t.city}</div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <button onClick={() => updateStatus(t.tenantId, 'active')} className="py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Approve</button>
                      <button onClick={() => updateStatus(t.tenantId, 'rejected')} className="py-1.5 rounded-lg border border-amber-300 text-amber-800 font-semibold">Reject</button>
                      <button onClick={() => removeTenant(t.tenantId, t.libraryName)} className="py-1.5 rounded-lg bg-red-600 text-white font-semibold">Remove</button>
                    </div>
                  </div>
                ))}
                {!pending.length && <p className="text-xs text-amber-800/80">No pending approvals.</p>}
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {managed.map((t) => (
                <div key={t.tenantId} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="font-bold text-sm">{t.libraryName}</div>
                      <div className="text-xs text-slate-500">{t.ownerName} · {t.loginId}</div>
                      <div className="text-xs text-slate-500">Expiry: {t.expiryDate || '—'}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100">{t.status.toUpperCase()}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      onClick={() => updateStatus(t.tenantId, t.status === 'blocked' ? 'active' : 'blocked')}
                      className="py-1.5 rounded-lg border border-slate-200 font-semibold"
                    >
                      {t.status === 'blocked' ? 'Unblock' : 'Block'}
                    </button>
                    <button
                      onClick={() => removeTenant(t.tenantId, t.libraryName)}
                      className="py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                    >
                      Remove Library
                    </button>
                  </div>
                </div>
              ))}
            </section>
          </div>
        ) : (
          <div className="space-y-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any owner, staff admin, or student..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {people.map((p) => (
                <div key={`${p.tenantId}-${p.kind}-${p.id}`} className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{p.name}</div>
                    <div className="text-xs text-slate-500 truncate">{p.label} · {p.lib}</div>
                    <div className="text-xs text-slate-500 truncate">{p.contact}</div>
                  </div>
                  <button
                    onClick={() =>
                      p.kind === 'owner'
                        ? removeTenant(p.tenantId, p.lib)
                        : removePerson(p.tenantId, p.kind, p.id, p.name)
                    }
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
