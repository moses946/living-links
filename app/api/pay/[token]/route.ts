import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { getLoopAccessToken } from '@/lib/loop-utils'
import {
  freshTxnReference,
  getCollectionAdapter,
  normalizeKenyanPhone,
  type CollectionChannel,
} from '@/lib/collectionAdapters'

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

const PHONE_PATTERN = /^(\+?254|0)\d{9}$/

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const body = await request.json().catch(() => null)
  const channel = body?.channel as CollectionChannel | undefined
  const phone = body?.phone as string | undefined

  if (channel !== 'LOOP' && channel !== 'MPESA') {
    return NextResponse.json({ error: 'Invalid payment channel' }, { status: 400 })
  }
  if (!phone || !PHONE_PATTERN.test(phone)) {
    return NextResponse.json({ error: 'Enter a valid phone number' }, { status: 400 })
  }

  const supabaseAdmin = getSupabaseAdmin()
  const { data: order, error: fetchError } = await supabaseAdmin
    .from('living_links')
    .select('id, amount, description, state')
    .eq('token', token)
    .single()

  if (fetchError || !order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 })
  }
  if (order.state !== 'PENDING_PAYMENT') {
    return NextResponse.json({ error: 'This order is not awaiting payment' }, { status: 409 })
  }

  const accessToken = await getLoopAccessToken()
  if (!accessToken) {
    return NextResponse.json({ error: 'Payment provider auth failed' }, { status: 502 })
  }

  const normalizedPhone = normalizeKenyanPhone(phone)
  const txnReference = freshTxnReference()
  const adapter = getCollectionAdapter(channel)
  const callBackUrl = `${requiredEnv('APP_BASE_URL')}/api/webhook/loop`

  const response = await fetch(adapter.url(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(
      adapter.buildBody({
        amount: Number(order.amount),
        buyerPhone: normalizedPhone,
        reason: order.description,
        orderRef: txnReference,
        callBackUrl,
      }),
    ),
  })

  const data = await response.json().catch(() => ({}))

  if (data.statusCode !== 200) {
    return NextResponse.json({ error: data.message ?? 'Payment initiation failed' }, { status: 400 })
  }

  await supabaseAdmin
    .from('living_links')
    .update({
      buyer_phone: normalizedPhone,
      collection_channel: channel,
      collection_txn_ref: txnReference,
    })
    .eq('id', order.id)

  return NextResponse.json({ initiated: true })
}
