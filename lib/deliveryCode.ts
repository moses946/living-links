import { randomUUID } from 'crypto'

// Short code shown once to the buyer when funds move to HELD, and required
// (together with their phone number) to confirm delivery and release funds.
export function generateDeliveryCode(): string {
  return randomUUID().split('-')[0].toUpperCase()
}
