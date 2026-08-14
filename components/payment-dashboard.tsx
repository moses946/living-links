'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Copy, Check, Link2, LockKeyhole, Plus, ShieldCheck, Sparkles, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

type LinkRow = {
  id: string
  amount: number
  description: string
  state: 'PENDING_PAYMENT' | 'HELD' | 'RELEASED' | 'FAILED'
  token: string
  created_at: string
}

function money(value: number) {
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 }).format(value)
}

function makeToken(description: string) {
  return `${description.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Math.random().toString(36).slice(2, 8)}`
}

const STATE_LABEL: Record<LinkRow['state'], string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  HELD: 'Held in escrow',
  RELEASED: 'Released',
  FAILED: 'Failed',
}

export function PaymentDashboard() {
  const router = useRouter()
  const [links, setLinks] = useState<LinkRow[]>([])
  const [activeTab, setActiveTab] = useState<'links' | 'activity'>('links')
  const [showCreate, setShowCreate] = useState(false)
  const [selected, setSelected] = useState<LinkRow | null>(null)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [payoutPhone, setPayoutPhone] = useState('')
  const [createError, setCreateError] = useState('')

  const loadLinks = useCallback(async () => {
    const { data } = await supabase
      .from('living_links')
      .select('id, amount, description, state, token, created_at')
      .order('created_at', { ascending: false })
    if (data) setLinks(data as LinkRow[])
    setLoading(false)
  }, [])

  useEffect(() => { void loadLinks() }, [loadLinks])
  const held = useMemo(() => links.filter((link) => link.state === 'HELD').reduce((sum, link) => sum + Number(link.amount), 0), [links])
  const released = useMemo(() => links.filter((link) => link.state === 'RELEASED').reduce((sum, link) => sum + Number(link.amount), 0), [links])

  // Simple, clearly-labelled heuristic — not a real credit bureau score.
  const creditScore = useMemo(() => {
    if (links.length === 0) return 700
    const completed = links.filter((l) => l.state === 'RELEASED').length
    const ratio = completed / links.length
    return Math.min(850, 700 + Math.floor(ratio * 150))
  }, [links])

  async function createLink(event: React.FormEvent) {
    event.preventDefault()
    setCreateError('')
    const numericAmount = Number(amount)
    if (!description.trim() || !numericAmount || numericAmount <= 0) return
    if (!payoutPhone.trim()) {
      setCreateError('Enter the phone number funds should be released to.')
      return
    }

    const { data: userData } = await supabase.auth.getUser()
    const userId = userData.user?.id
    if (!userId) {
      setCreateError('Your session expired — please log in again.')
      return
    }

    // Escrow-hold is the only path here — there is no option to skip it and
    // pay the merchant directly, and every link starts unpaid, not pre-held.
    const next = {
      amount: numericAmount,
      description: description.trim(),
      payout_phone: payoutPhone.trim(),
      state: 'PENDING_PAYMENT' as const,
      token: makeToken(description),
      user_id: userId,
    }
    const { data, error } = await supabase.from('living_links').insert(next).select().single()
    if (error || !data) {
      setCreateError('Could not create this link — please try again.')
      return
    }
    setLinks((current) => [data as LinkRow, ...current])
    setSelected(data as LinkRow)
    setDescription('')
    setAmount('')
    setPayoutPhone('')
    setShowCreate(false)
  }

  async function copyLink(link: LinkRow) {
    await navigator.clipboard?.writeText(`${window.location.origin}/pay/${link.token}`)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <main id="main-content" className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 pb-10 pt-6 sm:max-w-2xl sm:px-8">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5"><div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground"><Link2 className="size-4" aria-hidden="true" /></div><span className="font-semibold tracking-tight">Chequeout</span></div>
          <button aria-label="Sign out" onClick={async () => { await supabase.auth.signOut(); router.replace('/') }} className="grid size-9 place-items-center rounded-full border border-border bg-card text-sm font-semibold">JD</button>
        </header>

        <section className="pt-10"><p className="text-sm text-muted-foreground">Good morning, Jordan</p><div className="mt-2 flex items-end justify-between"><h1 className="text-3xl font-semibold tracking-tight">Your links</h1><button onClick={() => setShowCreate(true)} className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm"><Plus className="size-4" aria-hidden="true" /> Create</button></div></section>

        <section className="mt-7 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-5 flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">Credit Score</span><Sparkles className="size-4 text-primary" aria-hidden="true" /></div>
            <p className="text-2xl font-semibold tracking-tight">{creditScore}</p>
            <p className="mt-1 text-xs text-muted-foreground">Based on history</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-5 flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">Held</span><LockKeyhole className="size-4 text-muted-foreground" aria-hidden="true" /></div>
            <p className="text-2xl font-semibold tracking-tight">{money(held)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{links.filter((l) => l.state === 'HELD').length} active</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-5 flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">Received</span><ArrowDownLeft className="size-4 text-muted-foreground" aria-hidden="true" /></div>
            <p className="text-2xl font-semibold tracking-tight">{money(released)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Total</p>
          </div>
        </section>

        <div className="mt-8 flex gap-6 border-b border-border">
          <button onClick={() => setActiveTab('links')} aria-current={activeTab === 'links' ? 'page' : undefined} className={`border-b-2 pb-3 text-sm font-semibold ${activeTab === 'links' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>Payment links</button>
          <button onClick={() => setActiveTab('activity')} aria-current={activeTab === 'activity' ? 'page' : undefined} className={`border-b-2 pb-3 text-sm font-semibold ${activeTab === 'activity' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>Activity</button>
        </div>

        {activeTab === 'links' ? (
          <section className="divide-y divide-border">
            {loading ? (
              <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading your links...</p>
            ) : links.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No payment links yet. Create your first link above.</p>
            ) : (
              links.map((link) => (
                <button key={link.id} onClick={() => setSelected(link)} className="flex w-full items-center justify-between gap-4 py-5 text-left">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`size-2 rounded-full ${link.state === 'HELD' ? 'bg-accent' : 'bg-foreground'}`} aria-hidden="true" />
                      <span className="truncate font-medium">{link.description}</span>
                    </div>
                    <p className="mt-1 pl-4 text-sm text-muted-foreground">{STATE_LABEL[link.state]}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2"><span className="font-semibold">{money(Number(link.amount))}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></div>
                </button>
              ))
            )}
          </section>
        ) : (
          <section className="space-y-4 py-6">
            {links.length === 0 ? (
              <p className="text-center text-sm text-muted-foreground">Your activity will appear here.</p>
            ) : (
              links.map((link) => (
                <ActivityRow
                  key={link.id}
                  icon={link.state === 'RELEASED' ? <ArrowUpRight aria-hidden="true" /> : <ArrowDownLeft aria-hidden="true" />}
                  title={STATE_LABEL[link.state]}
                  detail={link.description}
                  amount={money(Number(link.amount))}
                />
              ))
            )}
          </section>
        )}

        <div className="mt-auto flex items-center justify-center gap-2 pt-10 text-xs text-muted-foreground"><ShieldCheck className="size-4" aria-hidden="true" /> Secure payments powered by LOOP</div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-10 flex items-end justify-center bg-foreground/30 p-3 sm:items-center">
          <form onSubmit={createLink} className="w-full max-w-md rounded-3xl bg-card p-6 shadow-xl">
            <div className="mb-6 flex items-center justify-between">
              <div><p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">New link</p><h2 className="mt-1 text-2xl font-semibold">Request payment</h2></div>
              <button type="button" onClick={() => setShowCreate(false)} className="grid size-9 place-items-center rounded-full bg-muted" aria-label="Close">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <label className="mb-4 block text-sm font-medium" htmlFor="new-link-description">
              What is this for?
              <input id="new-link-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Website design" className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 outline-none ring-ring focus:ring-2" required />
            </label>
            <label className="mb-4 block text-sm font-medium" htmlFor="new-link-amount">
              Amount
              <input id="new-link-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="KES 0.00" className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 outline-none ring-ring focus:ring-2" required />
            </label>
            <label className="mb-6 block text-sm font-medium" htmlFor="new-link-payout-phone">
              Your payout phone number
              <input id="new-link-payout-phone" type="tel" placeholder="07XXXXXXXX" value={payoutPhone} onChange={(e) => setPayoutPhone(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 outline-none ring-ring focus:ring-2" required />
            </label>
            {createError && <p role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm">{createError}</p>}
            <button className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground">Create payment link <ChevronRight className="size-4" aria-hidden="true" /></button>
          </form>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-10 flex items-end justify-center bg-foreground/30 p-3 sm:items-center">
          <div className="w-full max-w-md rounded-3xl bg-card p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <span className={`size-2 rounded-full ${selected.state === 'HELD' ? 'bg-green-500' : selected.state === 'RELEASED' ? 'bg-primary' : selected.state === 'FAILED' ? 'bg-red-500' : 'bg-amber-500'}`} aria-hidden="true" /> {STATE_LABEL[selected.state]}
                </div>
                <h2 className="text-2xl font-semibold">{money(Number(selected.amount))}</h2>
                <p className="mt-1 text-muted-foreground">{selected.description}</p>
              </div>
              <button onClick={() => setSelected(null)} className="grid size-9 place-items-center rounded-full bg-muted" aria-label="Close">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="my-6 rounded-2xl bg-muted p-4">
              <div className="flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-xl bg-card"><Sparkles className="size-4" aria-hidden="true" /></div>
                <div>
                  <p className="text-sm font-semibold">Protected by escrow</p>
                  <p className="mt-1 text-xs text-muted-foreground">Funds stay held until the buyer confirms delivery.</p>
                </div>
              </div>
            </div>

            {selected.state === 'HELD' && (
              <div className="mb-6 flex flex-col items-center justify-center rounded-2xl border border-border bg-white p-6">
                <p className="mb-3 text-sm font-semibold text-foreground">Delivery confirmation QR</p>
                <QRCodeSVG
                  value={`${window.location.origin}/confirm/${selected.token}`}
                  size={128}
                  role="img"
                  aria-label="QR code linking to the delivery confirmation page for this order"
                />
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => copyLink(selected)} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-border font-semibold">
                {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}
              </button>

              {selected.state === 'HELD' && (
                <div className="flex flex-1 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-muted-foreground">
                  Awaiting buyer confirmation
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function ActivityRow({ icon, title, detail, amount }: { icon: React.ReactNode; title: string; detail: string; amount: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</div>
      <div className="flex-1"><p className="text-sm font-medium">{title}</p><p className="text-xs text-muted-foreground">{detail}</p></div>
      <span className="text-sm font-semibold">{amount}</span>
    </div>
  )
}
