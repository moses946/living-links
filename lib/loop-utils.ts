import { createHmac } from 'crypto';
import { v4 as uuidv4 } from 'uuid';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

// LOOP Constants — read from env, never hardcode credentials in source.
export function getLoopTillNo(): string {
  return requiredEnv('LOOP_TILL_NUMBER');
}

export function getLoopSigningSecret(): string {
  return requiredEnv('LOOP_TILL_SECRET');
}

// Signature logic as per documentation
export function generateLoopSignature(tillNo: string, timestamp: string, nonce: string, secret: string) {
  // Canonical string: tillNo|timestamp|nonce
  const canonicalString = `${tillNo}|${timestamp}|${nonce}`;
  return createHmac('sha256', secret)
    .update(canonicalString)
    .digest('hex'); // Returns lowercase hex by default
}

export function generateTimestamp() {
  // Format: YYYY-MM-DDTHH:mm:ssZ
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function generateNonce() {
  return uuidv4().toLowerCase();
}

/**
 * Fetches OAuth2 token from LOOP.
 */
export async function getLoopAccessToken() {
  const consumerKey = requiredEnv('LOOP_CONSUMER_KEY');
  const consumerSecret = requiredEnv('LOOP_CONSUMER_SECRET');
  const credentials = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');

  const response = await fetch(`${requiredEnv('LOOP_BASE_URL')}/gateway/auth/1.0/oauth2/token`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${credentials}`
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
    }),
  });

  const data = await response.json();
  
  if (!data.access_token) {
    console.error("LOOP Auth Error:", data);
    return null;
  }
  
  return data.access_token;
}

/**
 * Send funds from Merchant Till to Recipient
 */
export async function sendMoneyLoop(
  fromTill: string, 
  recipientPhone: string, 
  amount: number, 
  purpose: string, 
  orderRef: string, 
  token: string
) {
  const timestamp = generateTimestamp();
  const nonce = generateNonce();
  
  // Note: Docs say signature uses merchantTill|timestamp|nonce
  const signature = generateLoopSignature(fromTill, timestamp, nonce, getLoopSigningSecret());

  const payload = {
    serviceCode: "MRCHNT_SENDMONEY",
    txnReference: orderRef,
    requestParameters: {
      channel: "LOOP",
      merchantTill: fromTill,
      recipientMobileNo: recipientPhone,
      amount: amount.toFixed(2),
      purposeOfPayment: purpose,
      timestamp,
      nonce,
      signature
    }
  };

  return await fetch(`${requiredEnv('LOOP_BASE_URL')}/gateway/send-money-loop/1.0/services/process-service-request2`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify(payload),
  });
}
