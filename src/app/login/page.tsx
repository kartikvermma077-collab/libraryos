'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';

type AuthTab = 'signin' | 'signup' | 'student';

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTab>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Sign-up fields
  const [libName, setLibName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [city, setCity] = useState('');
  const [totalSeats, setTotalSeats] = useState(50);

  // Student fields
  const [studentPhone, setStudentPhone] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleUnifiedSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const cleanId = identifier.trim().toLowerCase();
      const passHash = await sha256Hex(password);

      // 1. Try Super Admin RPC (same Sign In form works for Admin on mobile!)
      const { data: saRes } = await supabase.rpc('saas_admin_login', {
        p_key_hash: passHash,
        p_login_id: cleanId,
      });
      if (saRes?.ok) {
        sessionStorage.setItem('libraryos_sa_key_hash', passHash);
        router.push('/admin');
        return;
      }

      // 2. Try Supabase Auth if identifier is an email
      if (cleanId.includes('@')) {
        const { error: authErr } = await supabase.auth.signInWithPassword({
          email: cleanId,
          password,
        });
        if (!authErr) {
          router.push('/');
          router.refresh();
          return;
        }
      }

      // 3. Try Multi-Tenant Live Cloud RPC (Owner or Staff Admin)
      const { data: meta } = await supabase.rpc('saas_get_login_meta', { p_login_id: cleanId });
      if (meta?.found && meta.kind === 'owner') {
        const saltedHash = await sha256Hex(`${meta.salt}:${password}`);
        const { data: ownerRes } = await supabase.rpc('saas_login_owner', {
          p_login_id: cleanId,
          p_password_hash: saltedHash,
        });
        if (!ownerRes?.ok) {
          setError(ownerRes?.error || 'Invalid password.');
          return;
        }
        if (ownerRes.account.status === 'pending_approval') {
          setInfo('Your library registration is pending Super Admin approval.');
          return;
        }
        if (ownerRes.account.status !== 'active') {
          setError(`Account status is ${ownerRes.account.status}. Contact Super Admin.`);
          return;
        }
        router.push('/');
        return;
      }

      const { data: staffRes } = await supabase.rpc('saas_login_staff', {
        p_login_id: cleanId,
        p_pass_plain_or_hash: passHash,
      });
      if (staffRes?.ok) {
        router.push('/');
        return;
      }

      setError('Invalid credentials. Check your mobile/email/admin ID and password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to Supabase.');
    } finally {
      setLoading(false);
    }
  }

  async function handleOwnerSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      const passwordHash = await sha256Hex(`${salt}:${password}`);
      const tenantId = `ten_${salt.slice(0, 12)}`;
      const expiryDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

      const { data, error: rpcErr } = await supabase.rpc('saas_register_tenant', {
        p_tenant_id: tenantId,
        p_login_id: identifier.trim().toLowerCase(),
        p_salt: salt,
        p_password_hash: passwordHash,
        p_library_name: libName.trim(),
        p_owner_name: ownerName.trim(),
        p_city: city.trim(),
        p_total_seats: totalSeats,
        p_expiry_date: expiryDate,
        p_workspace_json: { libraryName: libName.trim(), members: [], seats: [], users: [] },
      });

      if (rpcErr || !data?.ok) {
        setError(data?.error || rpcErr?.message || 'Registration failed.');
        return;
      }

      setInfo('Registration submitted! Super Admin can approve your library from mobile.');
      setTab('signin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setLoading(false);
    }
  }

  async function handleStudentLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const digits = studentPhone.replace(/\D/g, '').slice(-10);
      const { data } = await supabase.rpc('saas_login_student', {
        p_tenant_id: '',
        p_phone_digits: digits,
      });
      if (!data?.ok) {
        setError(data?.error || 'Student record not found.');
        return;
      }
      setInfo(
        `Welcome ${data.member.name} (${data.account.libraryName}) — Seat ${data.member.seatNo || 'Unseated'} · Status: ${data.member.paymentStatus}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Student Portal.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[#F8FAFC]">
      <div className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold">
              L
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">LibraryOS</h1>
              <p className="text-xs text-slate-500">Unified Owner, Admin &amp; Student Sign In</p>
            </div>
          </div>
          <Link
            href="/admin"
            className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
          >
            Mobile Admin Console
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('signin')}
            className={`py-2 rounded-lg transition ${tab === 'signin' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600'}`}
          >
            Sign In / Login
          </button>
          <button
            type="button"
            onClick={() => setTab('signup')}
            className={`py-2 rounded-lg transition ${tab === 'signup' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600'}`}
          >
            Owner Sign Up
          </button>
          <button
            type="button"
            onClick={() => setTab('student')}
            className={`py-2 rounded-lg transition ${tab === 'student' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600'}`}
          >
            Student Portal
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            {info}
          </div>
        )}

        {tab === 'signin' && (
          <form onSubmit={handleUnifiedSignIn} className="space-y-4">
            <div>
              <label htmlFor="id" className="block text-xs font-semibold text-slate-700 mb-1">
                Mobile Number, Email, or Admin ID
              </label>
              <input
                id="id"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                placeholder="9876543210, owner@library.in, or admin"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700 mb-1">
                Password / Control Key
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 pl-3.5 pr-14 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 font-medium px-2 py-1"
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-blue-600 text-white py-2.5 text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? 'Signing in…' : 'Sign In / Login'}
            </button>
            <p className="text-[11px] text-slate-500">
              Same single login screen for Library Owners, Staff Admins, and Super Admin across mobile and desktop.
            </p>
          </form>
        )}

        {tab === 'signup' && (
          <form onSubmit={handleOwnerSignUp} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={libName}
                onChange={(e) => setLibName(e.target.value)}
                placeholder="Library Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Owner Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Mobile Number or Email"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={2}
                max={500}
                required
                value={totalSeats}
                onChange={(e) => setTotalSeats(Number(e.target.value) || 50)}
                placeholder="Total Seats"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City / Address"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="password"
              minLength={6}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create Password (min 6 chars)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-600 text-white py-2.5 text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
            >
              {loading ? 'Submitting…' : 'Submit for Admin Approval'}
            </button>
          </form>
        )}

        {tab === 'student' && (
          <form onSubmit={handleStudentLogin} className="space-y-4">
            <div>
              <label htmlFor="stu-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Registered 10-Digit Mobile / WhatsApp Number
              </label>
              <input
                id="stu-phone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="\d{10}"
                required
                value={studentPhone}
                onChange={(e) => setStudentPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                placeholder="9876543210"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-slate-900 text-white py-2.5 text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? 'Checking…' : 'Open Student Portal'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
