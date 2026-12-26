import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CaptureMediaType,
  ExpiryPolicy,
  TraceCategory,
  TraceRecord,
  UnlockRadiusMeters,
} from '../../src/types/trace.ts';
import { offsetGeoPoint } from '../../src/utils/geo.ts';
import { createSealProof } from '../../src/utils/sealCrypto.ts';
import { nodeSha256 } from './attestationVerifier.ts';

export interface StoredTraceRow {
  id: string;
  title: string;
  category: TraceCategory;
  media_type: CaptureMediaType;
  teaser: string;
  body: string;
  place_label: string;
  lat: number;
  lng: number;
  accuracy_meters: number;
  unlock_radius_meters: UnlockRadiusMeters;
  expiry: ExpiryPolicy;
  created_at_iso: string;
  expires_at_iso: string | null;
  seal_id: string;
  content_hash: string;
  canonical_hash: string;
  captured_at_iso: string;
  capture_source: 'live_sensor';
  attestation_level: TraceRecord['proof']['attestationLevel'];
  attestation_note: string;
  device_key_id: string;
  report_count: number;
  hidden: number;
}

export interface StoredTraceRecord {
  trace: TraceRecord;
  reportCount: number;
  hidden: boolean;
}

export function rowToStoredTrace(row: StoredTraceRow): StoredTraceRecord {
  return {
    trace: {
      id: row.id,
      title: row.title,
      category: row.category,
      mediaType: row.media_type,
      teaser: row.teaser,
      body: row.body,
      placeLabel: row.place_label,
      location: {
        lat: row.lat,
        lng: row.lng,
        accuracyMeters: row.accuracy_meters,
      },
      unlockRadiusMeters: row.unlock_radius_meters,
      expiry: row.expiry,
      createdAtIso: row.created_at_iso,
      expiresAtIso: row.expires_at_iso,
      proof: {
        sealId: row.seal_id,
        contentHash: row.content_hash,
        canonicalHash: row.canonical_hash,
        capturedAtIso: row.captured_at_iso,
        captureSource: row.capture_source,
        attestationLevel: row.attestation_level,
        attestationNote: row.attestation_note,
        deviceKeyId: row.device_key_id,
      },
      syncState: 'synced',
    },
    reportCount: row.report_count,
    hidden: row.hidden === 1,
  };
}

export class TraceDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS traces (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        media_type TEXT NOT NULL,
        teaser TEXT NOT NULL,
        body TEXT NOT NULL,
        place_label TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        accuracy_meters REAL NOT NULL DEFAULT 8,
        unlock_radius_meters INTEGER NOT NULL,
        expiry TEXT NOT NULL,
        created_at_iso TEXT NOT NULL,
        expires_at_iso TEXT,
        seal_id TEXT UNIQUE NOT NULL,
        content_hash TEXT NOT NULL,
        canonical_hash TEXT NOT NULL,
        captured_at_iso TEXT NOT NULL,
        capture_source TEXT NOT NULL,
        attestation_level TEXT NOT NULL,
        attestation_note TEXT NOT NULL,
        device_key_id TEXT NOT NULL,
        report_count INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_traces_geo ON traces (lat, lng);
      CREATE INDEX IF NOT EXISTS idx_traces_hidden ON traces (hidden);

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        key TEXT PRIMARY KEY,
        trace_id TEXT NOT NULL,
        created_at_iso TEXT NOT NULL,
        FOREIGN KEY (trace_id) REFERENCES traces (id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trace_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        reporter_fingerprint TEXT NOT NULL,
        created_at_iso TEXT NOT NULL,
        FOREIGN KEY (trace_id) REFERENCES traces (id) ON DELETE CASCADE
      );
    `);
  }

  async seedIfEmpty(): Promise<void> {
    const countRow = this.db.prepare('SELECT COUNT(*) as c FROM traces').get() as { c: number };
    if (countRow.c > 0) return;

    const now = Date.now();
    const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();
    const origin = { lat: 24.7136, lng: 46.6753, accuracyMeters: 8 };
    const seeds: Array<{
      title: string;
      category: TraceCategory;
      mediaType: CaptureMediaType;
      teaser: string;
      body: string;
      placeLabel: string;
      northM: number;
      eastM: number;
      radiusM: UnlockRadiusMeters;
      expiry: ExpiryPolicy;
      capturedAtIso: string;
    }> = [
      {
        title: 'تحذير مهم عن عزل الصوت في المبنى',
        category: 'warning',
        mediaType: 'voice',
        teaser: 'ملاحظة مختومة من ساكن سابق على بُعد أمتار منك.',
        body: 'قبل ما توقّع عقد الإيجار: الشقة ممتازة في الشتا لكن عزل الصوت ناحية الشارع الشرقي ضعيف بعد الساعة 11 مساءً، والضغط في الموية بيقل بالدور الرابع الصبح.',
        placeLabel: 'مدخل المبنى السكني — طريق الملك فهد',
        northM: 12,
        eastM: 8,
        radiusM: 25,
        expiry: 'permanent',
        capturedAtIso: hoursAgo(36),
      },
      {
        title: 'أفضل طاولة هادية للشغل وقت الغروب',
        category: 'secret',
        mediaType: 'photo',
        teaser: 'سر صغير تركه شخص واقف عند الزاوية الغربية.',
        body: 'الطاولة رقم 4 عند الشباك الجانبي فيها فيش كهرباء مخفي تحت الرف، وضوء الغروب ما يضرب الشاشة بين 4:30 و6:00 مساءً.',
        placeLabel: 'ركن المقهى الغربي — حي العليا',
        northM: 42,
        eastM: 20,
        radiusM: 50,
        expiry: '7d',
        capturedAtIso: hoursAgo(12),
      },
      {
        title: 'توثيق لحظي لازدحام البوابة الشمالية',
        category: 'witness',
        mediaType: 'photo',
        teaser: 'شهادة حيّة غير معدّلة لحالة المدخل الآن.',
        body: 'الصف عند البوابة الشمالية متحرّك خلال 6 دقائق فقط، بينما البوابة الشرقية مقفولة للصيانة حاليًا. الأفضل استخدام المسار الأيمن.',
        placeLabel: 'الساحة الشمالية — الممر الرئيسي',
        northM: 95,
        eastM: 60,
        radiusM: 50,
        expiry: '24h',
        capturedAtIso: hoursAgo(2),
      },
    ];

    for (const s of seeds) {
      const location = offsetGeoPoint(origin, s.northM, s.eastM);
      const proof = await createSealProof(
        {
          title: s.title,
          category: s.category,
          mediaType: s.mediaType,
          body: s.body,
          lat: location.lat,
          lng: location.lng,
          radiusM: s.radiusM,
          capturedAtIso: s.capturedAtIso,
          deviceKeyId: 'DEV-SEED-001',
        },
        nodeSha256,
      );
      const expiresAtIso =
        s.expiry === 'permanent'
          ? null
          : new Date(
              new Date(s.capturedAtIso).getTime() + (s.expiry === '24h' ? 24 : 168) * 3_600_000,
            ).toISOString();

      this.insertTrace({
        id: proof.sealId,
        title: s.title,
        category: s.category,
        mediaType: s.mediaType,
        teaser: s.teaser,
        body: s.body,
        placeLabel: s.placeLabel,
        location,
        unlockRadiusMeters: s.radiusM,
        expiry: s.expiry,
        createdAtIso: s.capturedAtIso,
        expiresAtIso,
        proof,
        syncState: 'synced',
      });
    }
  }

  getById(id: string): StoredTraceRecord | null {
    const row = this.db
      .prepare('SELECT * FROM traces WHERE id = ? OR seal_id = ? LIMIT 1')
      .get(id, id) as StoredTraceRow | undefined;
    return row ? rowToStoredTrace(row) : null;
  }

  listVisible(): StoredTraceRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM traces WHERE hidden = 0 ORDER BY created_at_iso DESC LIMIT 500')
      .all() as unknown as StoredTraceRow[];
    return rows.map(rowToStoredTrace);
  }

  getByIdempotencyKey(key: string): StoredTraceRecord | null {
    const row = this.db
      .prepare(
        `SELECT t.* FROM idempotency_keys k
         JOIN traces t ON t.id = k.trace_id
         WHERE k.key = ? LIMIT 1`,
      )
      .get(key) as StoredTraceRow | undefined;
    return row ? rowToStoredTrace(row) : null;
  }

  insertTrace(trace: TraceRecord, idempotencyKey?: string): void {
    const insertStmt = this.db.prepare(`
      INSERT INTO traces (
        id, title, category, media_type, teaser, body, place_label,
        lat, lng, accuracy_meters, unlock_radius_meters, expiry,
        created_at_iso, expires_at_iso, seal_id, content_hash, canonical_hash,
        captured_at_iso, capture_source, attestation_level, attestation_note,
        device_key_id, report_count, hidden
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, 0, 0
      )
    `);

    this.db.exec('BEGIN');
    try {
      insertStmt.run(
        trace.id,
        trace.title,
        trace.category,
        trace.mediaType,
        trace.teaser,
        trace.body,
        trace.placeLabel,
        trace.location.lat,
        trace.location.lng,
        trace.location.accuracyMeters ?? 8,
        trace.unlockRadiusMeters,
        trace.expiry,
        trace.createdAtIso,
        trace.expiresAtIso,
        trace.proof.sealId,
        trace.proof.contentHash,
        trace.proof.canonicalHash,
        trace.proof.capturedAtIso,
        trace.proof.captureSource,
        trace.proof.attestationLevel,
        trace.proof.attestationNote,
        trace.proof.deviceKeyId,
      );

      if (idempotencyKey) {
        this.db
          .prepare(
            'INSERT OR IGNORE INTO idempotency_keys (key, trace_id, created_at_iso) VALUES (?, ?, ?)',
          )
          .run(idempotencyKey, trace.id, new Date().toISOString());
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  addReport(
    traceId: string,
    reason: string,
    reporterFingerprint: string,
    hideThreshold: number,
  ): { reportCount: number; hidden: boolean } | null {
    const existing = this.getById(traceId);
    if (!existing) return null;

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'INSERT INTO reports (trace_id, reason, reporter_fingerprint, created_at_iso) VALUES (?, ?, ?, ?)',
        )
        .run(existing.trace.id, reason, reporterFingerprint, new Date().toISOString());

      const nextCount = existing.reportCount + 1;
      const shouldHide = nextCount >= hideThreshold ? 1 : existing.hidden ? 1 : 0;
      this.db
        .prepare('UPDATE traces SET report_count = ?, hidden = ? WHERE id = ?')
        .run(nextCount, shouldHide, existing.trace.id);
      this.db.exec('COMMIT');
      return { reportCount: nextCount, hidden: shouldHide === 1 };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  stats(): { totalTraces: number; visibleTraces: number; hiddenTraces: number; totalReports: number } {
    const total = this.db.prepare('SELECT COUNT(*) as c FROM traces').get() as { c: number };
    const hidden = this.db.prepare('SELECT COUNT(*) as c FROM traces WHERE hidden = 1').get() as {
      c: number;
    };
    const reports = this.db.prepare('SELECT COUNT(*) as c FROM reports').get() as { c: number };
    return {
      totalTraces: total.c,
      visibleTraces: total.c - hidden.c,
      hiddenTraces: hidden.c,
      totalReports: reports.c,
    };
  }

  close(): void {
    this.db.close();
  }
}
