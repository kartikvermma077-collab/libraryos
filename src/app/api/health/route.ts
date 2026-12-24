import { NextResponse } from 'next/server';

export async function GET() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  return NextResponse.json({
    service: 'LibraryOS API',
    status: 'ok',
    supabaseConfigured,
    timezone: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || 'Asia/Kolkata',
    currency: process.env.NEXT_PUBLIC_DEFAULT_CURRENCY || 'INR',
    timestamp: new Date().toISOString(),
  });
}
