import { readFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';
import { config } from '../../backend/src/config.js';
import { logger } from '../../backend/src/logger.js';
import type { NotificationChannel } from './copy.js';

export interface PushPayload {
  title: string;
  body: string;
  channel: NotificationChannel;
  data: Record<string, string>;
}

const LEGACY_INVALID = new Set(['NotRegistered', 'InvalidRegistration', 'MismatchSenderId']);
const V1_STALE = new Set(['UNREGISTERED', 'INVALID_ARGUMENT']);

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

let v1Auth: GoogleAuth | null = null;
let v1ProjectId: string | null = null;

function loadServiceAccount(): ServiceAccount | null {
  if (config.FCM_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(config.FCM_SERVICE_ACCOUNT_JSON) as ServiceAccount;
    } catch {
      logger.error('FCM_SERVICE_ACCOUNT_JSON is not valid JSON');
      return null;
    }
  }
  if (config.FCM_SERVICE_ACCOUNT_PATH) {
    try {
      return JSON.parse(readFileSync(config.FCM_SERVICE_ACCOUNT_PATH, 'utf8')) as ServiceAccount;
    } catch (err) {
      logger.error({ err, path: config.FCM_SERVICE_ACCOUNT_PATH }, 'could not read FCM service account file');
      return null;
    }
  }
  return null;
}

function v1Client() {
  const sa = loadServiceAccount();
  if (!sa?.project_id || !sa.private_key) return null;
  v1ProjectId = sa.project_id;
  v1Auth ??= new GoogleAuth({
    credentials: sa,
    scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
  });
  return v1Auth;
}

async function sendFcmV1(tokens: string[], payload: PushPayload): Promise<string[]> {
  const stale: string[] = [];
  const auth = v1Client();
  if (!auth || !v1ProjectId) return stale;

  const androidChannel =
    payload.channel === 'vendor_orders' ? 'vendor_orders' : payload.channel === 'offers' ? 'offers' : 'orders';
  const priority = payload.channel === 'vendor_orders' || payload.channel === 'orders' ? 'HIGH' : 'NORMAL';
  const data = Object.fromEntries(Object.entries({ ...payload.data, channel: androidChannel }).map(([k, v]) => [k, String(v)]));

  let accessToken: string;
  try {
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    accessToken = token.token ?? '';
  } catch (err) {
    logger.error({ err }, 'FCM v1: could not get access token');
    return stale;
  }
  if (!accessToken) return stale;

  const url = `https://fcm.googleapis.com/v1/projects/${v1ProjectId}/messages:send`;

  for (const token of tokens) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: payload.title, body: payload.body },
            data,
            android: {
              priority,
              notification: { channel_id: androidChannel },
            },
          },
        }),
      });
      if (res.ok) continue;
      const json = (await res.json()) as {
        error?: { message?: string; details?: { errorCode?: string }[] };
      };
      const code = json.error?.details?.find((d) => d.errorCode)?.errorCode;
      logger.warn({ token: token.slice(0, 12), code, message: json.error?.message }, 'FCM v1 send failed');
      if (code && V1_STALE.has(code)) stale.push(token);
    } catch (err) {
      logger.error({ err }, 'FCM v1 request error');
    }
  }
  return stale;
}

async function sendFcmLegacy(tokens: string[], payload: PushPayload): Promise<string[]> {
  const stale: string[] = [];
  const androidChannel =
    payload.channel === 'vendor_orders' ? 'vendor_orders' : payload.channel === 'offers' ? 'offers' : 'orders';

  const message = {
    notification: { title: payload.title, body: payload.body },
    data: Object.fromEntries(Object.entries({ ...payload.data, channel: androidChannel }).map(([k, v]) => [k, String(v)])),
    android: {
      priority: payload.channel === 'vendor_orders' || payload.channel === 'orders' ? 'high' : 'normal',
      notification: { channel_id: androidChannel },
    },
  };

  for (const token of tokens) {
    try {
      const res = await fetch('https://fcm.googleapis.com/fcm/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `key=${config.FCM_SERVER_KEY}`,
        },
        body: JSON.stringify({ to: token, ...message }),
      });
      const json = (await res.json()) as { success?: number; failure?: number; results?: { error?: string }[] };
      if (!res.ok || json.failure) {
        const err = json.results?.[0]?.error;
        logger.warn({ token: token.slice(0, 12), err }, 'FCM legacy send failed');
        if (err && LEGACY_INVALID.has(err)) stale.push(token);
      }
    } catch (err) {
      logger.error({ err }, 'FCM legacy request error');
    }
  }
  return stale;
}

/** Sends FCM to each token. Returns tokens that should be removed. Prefers HTTP v1 (service account). */
export async function sendFcm(tokens: string[], payload: PushPayload): Promise<string[]> {
  if (!tokens.length) return [];
  if (config.NODE_ENV === 'test') return [];

  const hasV1 = Boolean(config.FCM_SERVICE_ACCOUNT_PATH || config.FCM_SERVICE_ACCOUNT_JSON);
  if (hasV1) return sendFcmV1(tokens, payload);

  if (!config.FCM_SERVER_KEY) {
    logger.info({ tokens: tokens.length, title: payload.title }, 'FCM skipped (set FCM_SERVICE_ACCOUNT_PATH or FCM_SERVER_KEY)');
    return [];
  }
  return sendFcmLegacy(tokens, payload);
}