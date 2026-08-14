import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/admin'

// Public read of a payment link by token — used by the buyer-facing /pay page.
// Never exposes delivery_code_used internals beyond what's needed, and only
// reveals the delivery code once the link has actually reached HELD.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  const { data: order, error } = await getSupabaseAdmin()
    .from('living_links')
    .select('amount, description, state, collection_channel, delivery_code')
    .eq('token', token)
    .single()

  if (error || !order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 })
  }

  return NextResponse.json({
    amount: order.amount,
    description: order.description,
    state: order.state,
    collectionChannel: order.collection_channel,
    deliveryCode: order.state === 'HELD' ? order.delivery_code : null,
  })
}
