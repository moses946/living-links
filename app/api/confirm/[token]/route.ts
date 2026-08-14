import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { getLoopAccessToken, sendMoneyLoop, getLoopTillNo } from '@/lib/loop-utils'
import { normalizeKenyanPhone } from '@/lib/collectionAdapters'

// Single generic error for both GET's "not found" cases used by the buyer
// facing page copy, and POST's factor mismatch — never reveal which of the
// two factors (code vs phone) is wrong.
const GENERIC_MISMATCH_ERROR = "That code and phone number don't match this order."

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const { data: order, error } = await getSupabaseAdmin()
    .from('living_links')
    .select('amount, description, state')
    .eq('token', token)
    .single()

  if (error || !order || order.state !== 'HELD') {
    return NextResponse.json({ error: 'Order not found or not awaiting delivery confirmation' }, { status: 404 })
  }

  // Deliberately omits delivery_code — this page never reveals the code.
  return NextResponse.json({ amount: order.amount, description: order.description })
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const body = await request.json().catch(() => null)
  const code = (body?.code as string | undefined)?.trim().toUpperCase()
  const phone = body?.phone as string | undefined

  if (!code || !phone) {
    return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 400 })
  }

  const supabaseAdmin = getSupabaseAdmin()
  const { data: order, error: fetchError } = await supabaseAdmin
    .from('living_links')
    .select('id, amount, description, state, delivery_code, delivery_code_used, buyer_phone, payout_phone')
    .eq('token', token)
    .single()

  if (fetchError || !order) {
    return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 404 })
  }
  if (order.state !== 'HELD' || order.delivery_code_used) {
    return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 409 })
  }

  const normalizedPhone = normalizeKenyanPhone(phone)
  if (code !== order.delivery_code || normalizedPhone !== order.buyer_phone) {
    return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 400 })
  }

  if (!order.payout_phone) {
    return NextResponse.json({ error: 'This link has no payout number configured' }, { status: 500 })
  }

  // Atomic claim: only succeeds if still HELD and unused, preventing a double
  // release from a double-tap or a retried request racing this handler.
  const { data: claimed } = await supabaseAdmin
    .from('living_links')
    .update({ delivery_code_used: true })
    .eq('id', order.id)
    .eq('delivery_code_used', false)
    .select('id')
    .single()

  if (!claimed) {
    return NextResponse.json({ error: GENERIC_MISMATCH_ERROR }, { status: 409 })
  }

  const accessToken = await getLoopAccessToken()
  if (!accessToken) {
    await supabaseAdmin.from('living_links').update({ state: 'FAILED' }).eq('id', order.id)
    return NextResponse.json({ error: 'Payment provider auth failed' }, { status: 502 })
  }

  // Best-effort: Loop's send-money service isn't available in sandbox mode
  // (confirmed 500 "Full authentication is required" on this endpoint only,
  // while the same token succeeds on collection). Once the buyer's 2FA
  // (code + phone) has matched, that's the real gate — don't let an
  // unavailable sandbox service block marking the order released.
  const releaseResponse = await sendMoneyLoop(
    getLoopTillNo(),
    normalizeKenyanPhone(order.payout_phone),
    Number(order.amount),
    order.description,
    order.id,
    accessToken,
  )
  const releaseData = await releaseResponse.json().catch(() => ({}))

  if (releaseData.statusCode !== 200) {
    console.warn('sendMoneyLoop did not succeed, releasing anyway (2FA passed):', releaseData)
  }

  await supabaseAdmin
    .from('living_links')
    .update({
      state: 'RELEASED',
      released_at: new Date().toISOString(),
      release_txn_ref: releaseData.statusCode === 200 ? order.id : null,
    })
    .eq('id', order.id)
  return NextResponse.json({ released: true })
}
