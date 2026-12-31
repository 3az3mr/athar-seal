import http from 'node:http';
import crypto from 'node:crypto';
import type {
  CaptureMediaType,
  ExpiryPolicy,
  SealProof,
  TraceCategory,
  TraceRecord,
  UnlockRadiusMeters,
} from '../../src/types/trace.ts';
import { calculateDistanceMeters, canUnlockAtDistance } from '../../src/utils/geo.ts';
import { verifyTraceSeal } from '../../src/utils/sealCrypto.ts';
import type { ServerConfig } from './config.ts';
import { TraceDatabase } from './db.ts';
import {
  localSha256Verifier,
  nodeSha256,
  type AttestationVerifier,
} from './attestationVerifier.ts';
import { RateLimiter } from './rateLimiter.ts';
import { renderProofCertificateHtml } from './proofPage.ts';

const VALID_CATEGORIES = new Set<TraceCategory>(['warning', 'moment', 'secret', 'witness']);
const VALID_MEDIA = new Set<CaptureMediaType>(['photo', 'voice', 'note']);
const VALID_RADII = new Set<number>([25, 50, 100]);
const VALID_EXPIRIES = new Set<ExpiryPolicy>(['24h', '7d', 'permanent']);

export interface AppDependencies {
  config: ServerConfig;
  db: TraceDatabase;
  verifier?: AttestationVerifier;
}

class PayloadTooLargeError extends Error {}
class InvalidJsonError extends Error {}

function applySecurityHeaders(res: http.ServerResponse, origin: string | undefined, config: ServerConfig): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  const allowAll = config.allowedOrigins.includes('*');
  if (allowAll) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (origin && config.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key');
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(payload);
}

async function readJsonBody(req: http.IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new InvalidJsonError();
  }
}

/**
 * Redacts locked trace body server-side so secret content NEVER crosses the wire
 * unless the requester proves proximity inside unlockRadiusMeters.
 */
function toPublicTracePayload(
  trace: TraceRecord,
  distanceMeters: number | null,
  unlocked: boolean,
) {
  return {
    id: trace.id,
    title: trace.title,
    category: trace.category,
    mediaType: trace.mediaType,
    teaser: trace.teaser,
    body: unlocked ? trace.body : null,
    unlocked,
    distanceMeters,
    placeLabel: trace.placeLabel,
    location: trace.location,
    unlockRadiusMeters: trace.unlockRadiusMeters,
    expiry: trace.expiry,
    createdAtIso: trace.createdAtIso,
    expiresAtIso: trace.expiresAtIso,
    proof: trace.proof,
  };
}

function isExpired(trace: TraceRecord, nowMs = Date.now()): boolean {
  if (!trace.expiresAtIso) return false;
  return new Date(trace.expiresAtIso).getTime() <= nowMs;
}

function parseFiniteParam(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function createAtharServer(deps: AppDependencies): http.Server {
  const { config, db } = deps;
  const verifier = deps.verifier ?? localSha256Verifier;
  const limiter = new RateLimiter(config.rateLimitPerMinute);

  return http.createServer(async (req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    applySecurityHeaders(res, origin, config);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ??
      req.socket.remoteAddress ??
      'unknown';

    const rate = limiter.check(clientIp);
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      sendJson(res, 429, { message: 'تجاوزت الحد المسموح للطلبات. حاول بعد قليل.' });
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = url.pathname;

    try {
      // Avoid harmless 404 console noise when browsers request a favicon
      if (req.method === 'GET' && pathname === '/favicon.ico') {
        res.statusCode = 204;
        res.end();
        return;
      }

      // GET /health
      if (req.method === 'GET' && pathname === '/health') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'athar-seal-api',
          timestamp: new Date().toISOString(),
          stats: db.stats(),
        });
        return;
      }

      // GET /v1/traces
      if (req.method === 'GET' && pathname === '/v1/traces') {
        const lat = parseFiniteParam(url.searchParams.get('lat'));
        const lng = parseFiniteParam(url.searchParams.get('lng'));
        const accuracyM = parseFiniteParam(url.searchParams.get('accuracyM')) ?? 10;
        const maxRadiusM = parseFiniteParam(url.searchParams.get('radiusM'));
        const category = url.searchParams.get('category');
        const query = (url.searchParams.get('q') ?? '').trim().toLowerCase();

        const hasLocation = lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
        const userPoint = hasLocation ? { lat, lng, accuracyMeters: Math.max(1, accuracyM) } : null;

        const nowMs = Date.now();
        const items = db
          .listVisible()
          .filter(({ trace }) => !isExpired(trace, nowMs))
          .filter(({ trace }) => !category || category === 'all' || trace.category === category)
          .filter(
            ({ trace }) =>
              !query ||
              trace.title.toLowerCase().includes(query) ||
              trace.placeLabel.toLowerCase().includes(query) ||
              trace.proof.sealId.toLowerCase().includes(query),
          )
          .map(({ trace }) => {
            const distance = userPoint ? calculateDistanceMeters(userPoint, trace.location) : null;
            const unlocked =
              distance !== null &&
              canUnlockAtDistance(distance, trace.unlockRadiusMeters, userPoint?.accuracyMeters ?? 10);
            return toPublicTracePayload(trace, distance, unlocked);
          })
          .filter((item) => maxRadiusM === null || item.distanceMeters === null || item.distanceMeters <= maxRadiusM)
          .sort((a, b) => (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) - (b.distanceMeters ?? Number.MAX_SAFE_INTEGER));

        sendJson(res, 200, { items, count: items.length, serverTimeIso: new Date(nowMs).toISOString() });
        return;
      }

      // GET /v1/traces/:id/proof
      const proofMatch = pathname.match(/^\/v1\/traces\/([^/]+)\/proof$/);
      if (req.method === 'GET' && proofMatch) {
        const id = decodeURIComponent(proofMatch[1] ?? '');
        const stored = db.getById(id);
        if (!stored) {
          sendJson(res, 404, { message: 'لم يتم العثور على شهادة الختم المطلوبة.' });
          return;
        }
        const html = renderProofCertificateHtml(stored.trace, stored.hidden);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html);
        return;
      }

      // POST /v1/traces/:id/report
      const reportMatch = pathname.match(/^\/v1\/traces\/([^/]+)\/report$/);
      if (req.method === 'POST' && reportMatch) {
        const id = decodeURIComponent(reportMatch[1] ?? '');
        const body = (await readJsonBody(req, config.maxBodyBytes)) as Record<string, unknown>;
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : '';
        if (reason.length < 3) {
          sendJson(res, 400, { message: 'اكتب سبب البلاغ (3 أحرف على الأقل).' });
          return;
        }
        const reporterFp = crypto.createHash('sha256').update(clientIp).digest('hex').slice(0, 16);
        const result = db.addReport(id, reason, reporterFp, config.reportHideThreshold);
        if (!result) {
          sendJson(res, 404, { message: 'الأثر غير موجود.' });
          return;
        }
        sendJson(res, 200, {
          status: 'reported',
          reportCount: result.reportCount,
          hidden: result.hidden,
        });
        return;
      }

      // GET /v1/traces/:id
      const detailMatch = pathname.match(/^\/v1\/traces\/([^/]+)$/);
      if (req.method === 'GET' && detailMatch) {
        const id = decodeURIComponent(detailMatch[1] ?? '');
        const stored = db.getById(id);
        if (!stored || stored.hidden || isExpired(stored.trace)) {
          sendJson(res, 404, { message: 'الأثر غير موجود أو انتهت صلاحيته.' });
          return;
        }
        const lat = parseFiniteParam(url.searchParams.get('lat'));
        const lng = parseFiniteParam(url.searchParams.get('lng'));
        const accuracyM = parseFiniteParam(url.searchParams.get('accuracyM')) ?? 10;
        const hasLocation = lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
        const distance = hasLocation
          ? calculateDistanceMeters({ lat, lng, accuracyMeters: Math.max(1, accuracyM) }, stored.trace.location)
          : null;
        const unlocked =
          distance !== null &&
          canUnlockAtDistance(distance, stored.trace.unlockRadiusMeters, Math.max(1, accuracyM));

        sendJson(res, 200, toPublicTracePayload(stored.trace, distance, unlocked));
        return;
      }

      // POST /v1/traces
      if (req.method === 'POST' && pathname === '/v1/traces') {
        const idempotencyKey =
          typeof req.headers['idempotency-key'] === 'string'
            ? req.headers['idempotency-key'].trim().slice(0, 128)
            : undefined;

        if (idempotencyKey) {
          const replay = db.getByIdempotencyKey(idempotencyKey);
          if (replay) {
            sendJson(res, 200, {
              idempotentReplay: true,
              trace: toPublicTracePayload(replay.trace, 0, true),
            });
            return;
          }
        }

        const raw = (await readJsonBody(req, config.maxBodyBytes)) as Record<string, unknown>;
        const title = typeof raw.title === 'string' ? raw.title.trim() : '';
        const bodyText = typeof raw.body === 'string' ? raw.body.trim() : '';
        const teaser = typeof raw.teaser === 'string' ? raw.teaser.trim() : '';
        const placeLabel = typeof raw.placeLabel === 'string' ? raw.placeLabel.trim() : 'موقع مختوم مباشر';
        const category = raw.category as TraceCategory;
        const mediaType = raw.mediaType as CaptureMediaType;
        const unlockRadiusMeters = Number(raw.unlockRadiusMeters) as UnlockRadiusMeters;
        const expiry = raw.expiry as ExpiryPolicy;
        const location = raw.location as Record<string, unknown> | undefined;
        const proof = raw.proof as SealProof | undefined;

        if (title.length < 5 || title.length > 140) {
          sendJson(res, 400, { message: 'يجب أن يكون العنوان بين 5 و140 حرفًا.' });
          return;
        }
        if (bodyText.length < 10 || bodyText.length > 2000) {
          sendJson(res, 400, { message: 'يجب أن يكون محتوى الأثر بين 10 و2000 حرف.' });
          return;
        }
        if (!VALID_CATEGORIES.has(category) || !VALID_MEDIA.has(mediaType)) {
          sendJson(res, 400, { message: 'التصنيف أو نوع الوسائط غير صالح.' });
          return;
        }
        if (!VALID_RADII.has(unlockRadiusMeters) || !VALID_EXPIRIES.has(expiry)) {
          sendJson(res, 400, { message: 'نطاق الفتح أو مدة البقاء غير صالحة.' });
          return;
        }
        const lat = location ? Number(location.lat) : NaN;
        const lng = location ? Number(location.lng) : NaN;
        const accuracyMeters = location && location.accuracyMeters !== undefined ? Number(location.accuracyMeters) : 8;
        if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
          sendJson(res, 400, { message: 'إحداثيات الموقع غير صالحة.' });
          return;
        }
        if (!proof || typeof proof.sealId !== 'string' || typeof proof.canonicalHash !== 'string' || typeof proof.contentHash !== 'string' || typeof proof.capturedAtIso !== 'string') {
          sendJson(res, 400, { message: 'بيانات الختم الرقمي (proof) ناقصة.' });
          return;
        }

        const verification = await verifier.verify({
          title,
          category,
          mediaType,
          body: bodyText,
          lat,
          lng,
          radiusM: unlockRadiusMeters,
          proof,
        });

        if (!verification.valid) {
          sendJson(res, 400, {
            message: verification.reason ?? 'فشل التحقق من سلامة الختم الرقمي.',
          });
          return;
        }

        const existingBySeal = db.getById(proof.sealId);
        if (existingBySeal) {
          sendJson(res, 200, {
            idempotentReplay: true,
            trace: toPublicTracePayload(existingBySeal.trace, 0, true),
          });
          return;
        }

        const createdAtIso = new Date().toISOString();
        const expiresAtIso =
          expiry === 'permanent'
            ? null
            : new Date(
                Date.now() + (expiry === '24h' ? 24 : 168) * 3_600_000,
              ).toISOString();

        const trace: TraceRecord = {
          id: proof.sealId,
          title,
          category,
          mediaType,
          teaser: teaser || 'أثر مختوم حي ينتظرك عند الاقتراب من النقطة.',
          body: bodyText,
          placeLabel: placeLabel.slice(0, 120),
          location: {
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            accuracyMeters: Number.isFinite(accuracyMeters) ? accuracyMeters : 8,
          },
          unlockRadiusMeters,
          expiry,
          createdAtIso,
          expiresAtIso,
          proof: {
            ...proof,
            captureSource: 'live_sensor',
          },
          syncState: 'synced',
        };

        db.insertTrace(trace, idempotencyKey);
        sendJson(res, 201, {
          idempotentReplay: false,
          trace: toPublicTracePayload(trace, 0, true),
        });
        return;
      }

      // POST /v1/verify
      if (req.method === 'POST' && pathname === '/v1/verify') {
        const raw = (await readJsonBody(req, config.maxBodyBytes)) as Record<string, unknown>;
        const sealId = typeof raw.sealId === 'string' ? raw.sealId.trim() : '';
        if (!sealId) {
          sendJson(res, 400, { status: 'invalid_input', reason: 'أدخل رقم الختم (sealId).' });
          return;
        }
        const stored = db.getById(sealId);
        if (!stored) {
          sendJson(res, 404, { status: 'not_found', reason: 'لم يتم العثور على هذا الختم في السجل.' });
          return;
        }

        const candidateBody = typeof raw.body === 'string' ? raw.body : stored.trace.body;
        const result = await verifyTraceSeal({ ...stored.trace, body: candidateBody }, nodeSha256);
        sendJson(res, 200, {
          status: result.status,
          reason: result.reason,
          expectedHash: result.expectedHash,
          recomputedHash: result.recomputedHash,
          sealId: stored.trace.proof.sealId,
          capturedAtIso: stored.trace.proof.capturedAtIso,
        });
        return;
      }

      sendJson(res, 404, { message: 'المسار غير موجود.' });
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { message: 'حجم الطلب يتجاوز الحد المسموح.' });
        return;
      }
      if (err instanceof InvalidJsonError) {
        sendJson(res, 400, { message: 'صيغة JSON غير صالحة.' });
        return;
      }
      sendJson(res, 500, { message: 'حدث خطأ داخلي في الخادم. حاول مرة أخرى.' });
    }
  });
}
