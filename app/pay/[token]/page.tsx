'use client'

import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Link2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'

type OrderSummary = {
  amount: number
  description: string
  state: 'PENDING_PAYMENT' | 'HELD' | 'RELEASED' | 'FAILED'
  collectionChannel: 'LOOP' | 'MPESA' | null
  deliveryCode: string | null
}

const PHONE_PATTERN = /^(\+?254|0)\d{9}$/

export default function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const [token, setToken] = useState('')
  const [order, setOrder] = useState<OrderSummary | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [paying, setPaying] = useState<'LOOP' | 'MPESA' | null>(null)
  const [awaitingCallback, setAwaitingCallback] = useState(false)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  async function fetchOrder(currentToken: string) {
    const res = await fetch(`/api/orders/${currentToken}`)
    if (!res.ok) {
      setNotFound(true)
      return
    }
    const data = (await res.json()) as OrderSummary
    setOrder(data)
    if (data.state !== 'PENDING_PAYMENT' && pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
      setAwaitingCallback(false)
    }
  }

  useEffect(() => {
    void params.then(({ token: nextToken }) => {
      setToken(nextToken)
      void fetchOrder(nextToken)
    })
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [params])

  async function handlePay(channel: 'LOOP' | 'MPESA') {
    if (!PHONE_PATTERN.test(phone)) {
      setPhoneError('Enter a valid phone number, e.g. 07XXXXXXXX')
      return
    }
    setPhoneError('')
    setPaying(channel)
    try {
      const res = await fetch(`/api/pay/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, phone }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? 'Payment initiation failed')
        return
      }
      toast.success(`Prompt sent to ${phone}. Approve it on your phone to continue.`)
      setAwaitingCallback(true)
      pollRef.current = setInterval(() => void fetchOrder(token), 2000)
    } finally {
      setPaying(null)
    }
  }

  const confirmUrl = typeof window !== 'undefined' ? `${window.location.origin}/confirm/${token}` : ''

  return (
    <main id="main-content" className="min-h-screen bg-background px-5 py-8 text-foreground">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-md flex-col justify-between">
        <header className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Link2 className="size-4" aria-hidden="true" />
          </div>
          <span className="font-semibold tracking-tight">Chequeout</span>
        </header>

        <section className="rounded-3xl border border-border bg-card p-6">
          {notFound ? (
            <p role="alert" className="text-sm text-destructive">
              This payment link could not be found.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">You&apos;re paying for</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">
                {order?.description ?? (token ? 'Loading order…' : 'Loading…')}
              </h1>

              <div className="mt-4">
                <span
                  className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                    order?.state === 'HELD'
                      ? 'bg-green-100 text-green-700'
                      : order?.state === 'RELEASED'
                        ? 'bg-muted text-muted-foreground'
                        : order?.state === 'FAILED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {order?.state === 'HELD'
                    ? 'Your money is protected'
                    : order?.state === 'RELEASED'
                      ? 'Delivery confirmed — released'
                      : order?.state === 'FAILED'
                        ? 'Payment failed'
                        : 'Awaiting payment'}
                </span>
              </div>

              <p className="mt-8 text-5xl font-semibold tracking-tight">
                {order ? `KES ${Number(order.amount).toLocaleString()}` : '—'}
              </p>

              {order?.state === 'PENDING_PAYMENT' && (
                <>
                  <label className="mt-6 block text-sm font-medium" htmlFor="buyer-phone">
                    Phone number
                    <input
                      id="buyer-phone"
                      type="tel"
                      placeholder="07XXXXXXXX"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      aria-describedby={phoneError ? 'buyer-phone-error' : undefined}
                      aria-invalid={phoneError ? true : undefined}
                      className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 outline-none focus:ring-2 focus:ring-ring"
                    />
                  </label>
                  {phoneError && (
                    <p id="buyer-phone-error" role="alert" className="mt-1 text-sm text-destructive">
                      {phoneError}
                    </p>
                  )}

                  {awaitingCallback ? (
                    <p role="status" className="mt-6 text-sm text-muted-foreground">
                      Waiting for your payment to be confirmed…
                    </p>
                  ) : (
                    <div className="mt-6 flex flex-col gap-3">
                      <button
                        onClick={() => handlePay('LOOP')}
                        disabled={paying !== null}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-60"
                      >
                        {paying === 'LOOP' ? 'Initiating…' : 'Pay with Loop'}
                      </button>
                      <button
                        onClick={() => handlePay('MPESA')}
                        disabled={paying !== null}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border font-semibold disabled:opacity-60"
                      >
                        {paying === 'MPESA' ? 'Initiating…' : 'Pay with M-Pesa'}
                      </button>
                    </div>
                  )}
                </>
              )}

              {order?.state === 'HELD' && order.deliveryCode && (
                <div className="mt-6 flex flex-col items-center gap-4 rounded-2xl border border-border bg-muted p-5 text-center">
                  <p className="text-sm font-semibold">
                    Show this code and QR to the merchant once you receive your delivery.
                  </p>
                  <p className="font-mono text-3xl font-bold tracking-widest" aria-label={`Delivery code ${order.deliveryCode}`}>
                    {order.deliveryCode}
                  </p>
                  <QRCodeSVG
                    value={confirmUrl}
                    size={160}
                    role="img"
                    aria-label="QR code linking to the delivery confirmation page for this order"
                  />
                </div>
              )}
            </>
          )}
        </section>

        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4" aria-hidden="true" /> Secure payments powered by LOOP
        </p>
      </div>
    </main>
  )
}
