import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const removeRequestSchema = z.object({
  targetType: z.enum(['tenant', 'member', 'staff']),
  tenantId: z.string().min(1),
  targetId: z.string().min(1),
  adminKeyHash: z.string().min(8).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = removeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
    }

    const { targetType, tenantId, targetId, adminKeyHash } = parsed.data;
    const supabase = await createSupabaseServerClient();

    // Super Admin path via verified RPC (requires adminKeyHash matching saas_config)
    if (adminKeyHash) {
      if (targetType === 'tenant') {
        const { data, error } = await supabase.rpc('saas_admin_remove_tenant', {
          p_key_hash: adminKeyHash,
          p_tenant_id: tenantId,
        });
        if (error || !data?.ok) return NextResponse.json({ ok: false, error: data?.error || error?.message }, { status: 403 });
        return NextResponse.json({ ok: true });
      }
      if (targetType === 'member') {
        const { data, error } = await supabase.rpc('saas_admin_remove_member', {
          p_key_hash: adminKeyHash,
          p_tenant_id: tenantId,
          p_member_id: targetId,
        });
        if (error || !data?.ok) return NextResponse.json({ ok: false, error: data?.error || error?.message }, { status: 403 });
        return NextResponse.json({ ok: true });
      }
      const { data, error } = await supabase.rpc('saas_admin_remove_staff', {
        p_key_hash: adminKeyHash,
        p_tenant_id: tenantId,
        p_user_id: targetId,
      });
      if (error || !data?.ok) return NextResponse.json({ ok: false, error: data?.error || error?.message }, { status: 403 });
      return NextResponse.json({ ok: true });
    }

    // Authenticated Supabase Auth Owner/Admin path (enforced by RLS)
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    if (targetType === 'member') {
      const { error } = await supabase.from('members').delete().eq('id', targetId);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 403 });
      return NextResponse.json({ ok: true });
    }
    if (targetType === 'staff') {
      const { error } = await supabase.from('user_profiles').delete().eq('id', targetId);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 403 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: 'Super Admin credentials required to remove a library tenant.' }, { status: 403 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 }
    );
  }
}
