import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { allocateSeatSchema } from '@/lib/validation/schemas';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authErr } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: canManage } = await supabase.rpc('has_permission', { p_key: 'manage_seats' });
    if (!canManage) {
      return NextResponse.json({ error: 'Forbidden: missing manage_seats permission' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = allocateSeatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed', details: parsed.error.flatten() }, { status: 400 });
    }

    const { branch_id, seat_id, member_id, notes } = parsed.data;

    // Resolve tenant library_id from authenticated profile (never trust client-supplied library_id)
    const { data: profile, error: profErr } = await supabase
      .from('user_profiles')
      .select('library_id')
      .eq('id', user.id)
      .single();
    if (profErr || !profile) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 403 });
    }

    // DB trigger trg_validate_seat_booking & partial unique indexes enforce:
    //  1) single active booking per seat
    //  2) single active seat per member
    //  3) Boys/Girls section match & non-maintenance status
    const { data: booking, error: bkErr } = await supabase
      .from('seat_bookings')
      .insert({
        library_id: profile.library_id,
        branch_id,
        seat_id,
        member_id,
        allocated_by: user.id,
        status: 'active',
        notes: notes ?? null,
      })
      .select()
      .single();

    if (bkErr) {
      return NextResponse.json({ error: bkErr.message }, { status: 409 });
    }

    await supabase.from('seats').update({ status: 'occupied' }).eq('id', seat_id);
    await supabase.from('audit_logs').insert({
      library_id: profile.library_id,
      branch_id,
      actor_id: user.id,
      action: 'SEAT_ALLOCATE',
      entity_type: 'seat_booking',
      entity_id: booking.id,
      metadata: { seat_id, member_id },
    });

    return NextResponse.json({ booking }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
