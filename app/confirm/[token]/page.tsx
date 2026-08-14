'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Check, Link2, ShieldCheck } from 'lucide-react'

type ConfirmSummary = { amount: number; description: string }

export default function ConfirmPage({ params }: { params: Promise<{ token: string }> }) {
  const [token, setToken] = useState('')
  const [order, setOrder] = useState<ConfirmSummary | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [code, setCode] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [released, setReleased] = useState(false)

  useEffect(() => {
    void params.then(async ({ token: nextToken }) => {
      setToken(nextToken)
      const res = await fetch(`/api/confirm/${nextToken}`)
      if (!res.ok) {
        setNotFound(true)
        return
      }
      setOrder(await res.json())
    })
  }, [params])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch(`/api/confirm/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, phone }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Could not confirm delivery')
        return
      }
      setReleased(true)
    } finally {
      setSubmitting(false)
    }
  }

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
              This order isn&apos;t awaiting delivery confirmation.
            </p>
          ) : released ? (
            <div role="status" className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="grid size-14 place-items-center rounded-full bg-green-100 text-green-700">
                <Check className="size-6" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-semibold">Delivery confirmed</h1>
              <p className="text-sm text-muted-foreground">Funds have been released to the merchant.</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Confirm delivery for</p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight">{order?.description ?? 'Loading…'}</h1>
              <p className="mt-2 text-3xl font-semibold tracking-tight">
                {order ? `KES ${Number(order.amount).toLocaleString()}` : '—'}
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <label className="block text-sm font-medium" htmlFor="delivery-code">
                  Delivery code
                  <input
                    id="delivery-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    autoComplete="off"
                    className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 font-mono uppercase tracking-widest outline-none focus:ring-2 focus:ring-ring"
                    required
                  />
                </label>
                <label className="block text-sm font-medium" htmlFor="confirm-phone">
                  Your phone number
                  <input
                    id="confirm-phone"
                    type="tel"
                    placeholder="07XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 outline-none focus:ring-2 focus:ring-ring"
                    required
                  />
                </label>

                {error && (
                  <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {submitting ? 'Confirming…' : 'Confirm receipt'}
                </button>
              </form>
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
