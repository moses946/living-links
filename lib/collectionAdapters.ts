import { randomUUID } from 'crypto'
import {
  generateLoopSignature,
  generateNonce,
  generateTimestamp,
  getLoopSigningSecret,
  getLoopTillNo,
} from '@/lib/loop-utils'

export type CollectionChannel = 'LOOP' | 'MPESA'

// Kenyan numbers come in as 07xx/01xx or +2547xx/2547xx — Loop's API wants the
// 2547xxxxxxxx form consistently.
export function normalizeKenyanPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.startsWith('254')) return digits
  if (digits.startsWith('0')) return `254${digits.slice(1)}`
  if (digits.startsWith('7') || digits.startsWith('1')) return `254${digits}`
  return digits
}

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

interface BuildRequestArgs {
  amount: number
  buyerPhone: string
  reason: string
  orderRef: string
  callBackUrl: string
}

export interface CollectionAdapter {
  serviceCode: string
  url(): string
  buildBody(args: BuildRequestArgs): object
}

const tillNo = () => getLoopTillNo()
const secret = () => getLoopSigningSecret()

export const LoopCollectionAdapter: CollectionAdapter = {
  serviceCode: 'NEO_MRCHNT_RTP',
  url: () => `${requiredEnv('LOOP_BASE_URL')}/gateway/loop-prompt/2/services/process-request`,
  buildBody({ amount, buyerPhone, reason, orderRef, callBackUrl }) {
    const timestamp = generateTimestamp()
    const nonce = generateNonce()
    const signature = generateLoopSignature(tillNo(), timestamp, nonce, secret())
    return {
      serviceCode: this.serviceCode,
      txnReference: orderRef,
      requestParameters: {
        merchantTill: tillNo(),
        mobileNo: buyerPhone,
        amount: amount.toFixed(2),
        reason,
        callBackUrl,
        timestamp,
        nonce,
        signature,
      },
    }
  },
}

export const MpesaCollectionAdapter: CollectionAdapter = {
  serviceCode: 'NEO_MRCHNT_STK',
  url: () => `${requiredEnv('LOOP_BASE_URL')}/gateway/mpesa-prompt/2.0/services/process-request`,
  buildBody({ amount, buyerPhone, orderRef, callBackUrl }) {
    const timestamp = generateTimestamp()
    const nonce = generateNonce()
    const signature = generateLoopSignature(tillNo(), timestamp, nonce, secret())
    return {
      serviceCode: this.serviceCode,
      txnReference: orderRef,
      requestParameters: {
        tillNo: tillNo(),
        payMblNo: buyerPhone,
        amount: amount.toFixed(2),
        extRefNo: orderRef,
        callBackUrl,
        timestamp,
        nonce,
        signature,
      },
    }
  },
}

export function getCollectionAdapter(channel: CollectionChannel): CollectionAdapter {
  return channel === 'LOOP' ? LoopCollectionAdapter : MpesaCollectionAdapter
}

export function freshTxnReference(): string {
  return randomUUID()
}
