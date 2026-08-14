import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { generateDeliveryCode } from '@/lib/deliveryCode'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    console.log('Loop webhook received:', body)

    const txnReference: string | undefined =
      body.txnReference ?? body.data?.response?.transactionRef ?? body.data?.response?.responseDetails?.transactionRef

    const status = body.statusCode ?? body.status
    const succeeded = status === 200 || status === 'SUCCESS'

    if (!txnReference) {
      return NextResponse.json({ error: 'Missing txnReference' }, { status: 400 })
    }

    const supabaseAdmin = getSupabaseAdmin()
    const { data: order } = await supabaseAdmin
      .from('living_links')
      .select('id, state')
      .eq('collection_txn_ref', txnReference)
      .single()

    if (!order) {
      // Unknown reference — acknowledge so Loop doesn't retry forever, nothing to do.
      return NextResponse.json({ received: true }, { status: 200 })
    }

    // Idempotent: a duplicate callback for an order already past PENDING_PAYMENT
    // is a no-op, not a re-trigger.
    if (order.state !== 'PENDING_PAYMENT') {
      return NextResponse.json({ received: true }, { status: 200 })
    }

    if (succeeded) {
      await supabaseAdmin
        .from('living_links')
        .update({
          state: 'HELD',
          held_at: new Date().toISOString(),
          delivery_code: generateDeliveryCode(),
        })
        .eq('id', order.id)
    } else {
      await supabaseAdmin.from('living_links').update({ state: 'FAILED' }).eq('id', order.id)
    }

    return NextResponse.json({ received: true }, { status: 200 })
  } catch (error) {
    console.error('Webhook Error:', error)
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
