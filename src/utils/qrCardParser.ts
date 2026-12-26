const STRICT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMBEDDED_UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const RAW_HEX_TOKEN_REGEX = /^[0-9a-f]{64}$/i;

const SAFE_TOKEN_REGEX = /^[A-Za-z0-9_-]{6,128}$/;

/** يُستخدم لاكتشاف القيم التي تشبه UUID بصيغة مقاطع بالشرطات لكنها غير صالحة */
const HYPHENATED_ID_LIKE_REGEX = /^[0-9a-z]+(?:-[0-9a-z]+){3,}$/i;

export type ParsedQrPayloadKind =
  | 'uuid'
  | 'raw_token'
  | 'url_with_token'
  | 'url_with_uuid'
  | 'json_payload';

export interface ParsedQrCard {
  ok: boolean;
  /** الحمولة الأصلية الآمنة التي تُمرَّر إلى validate_restaurant_table_qr_scan(p_qr_payload) */
  rawPayload?: string;
  /** UUID محتمل مستخرج من نص/رابط/JSON فقط — لا يُعتمد ولا يُمرَّر إلى qr_card_id إلا بعد تأكيد الخادم */
  cardUuidCandidate?: string | null;
  /** رمز QR الخام (مثل 64 خانة Hex) — ممنوع تمريره إطلاقًا إلى عمود UUID في قاعدة البيانات */
  qrToken?: string | null;
  kind?: ParsedQrPayloadKind;
  error?: string;
}

export function isValidUuid(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  return STRICT_UUID_REGEX.test(value.trim());
}

export function isRawHexToken(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  return RAW_HEX_TOKEN_REGEX.test(value.trim());
}

/**
 * يستخرج UUID حقيقيًا صالحًا فقط (مثل card_id العائد من الخادم).
 * يرفض أي token خام (بما فيها 64 خانة Hex) أو أي نص غير مطابق لصيغة UUID.
 */
export function extractStrictUuid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!STRICT_UUID_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function classifySingleValue(raw: string): {
  kind: 'uuid' | 'raw_token';
  uuid: string | null;
  token: string | null;
} | { error: string } {
  const trimmed = raw.trim();

  if (STRICT_UUID_REGEX.test(trimmed)) {
    return { kind: 'uuid', uuid: trimmed.toLowerCase(), token: null };
  }

  if (RAW_HEX_TOKEN_REGEX.test(trimmed)) {
    return { kind: 'raw_token', uuid: null, token: trimmed.toLowerCase() };
  }

  if (HYPHENATED_ID_LIKE_REGEX.test(trimmed)) {
    return {
      error: 'صيغة معرّف البطاقة (UUID) غير صالحة.',
    };
  }

  if (SAFE_TOKEN_REGEX.test(trimmed)) {
    return { kind: 'raw_token', uuid: null, token: trimmed };
  }

  return { error: 'الكود الممسوح لا يحتوي على معرّف أو رمز بطاقة QR صالح.' };
}

/**
 * يحلّل محتوى كارت QR الممسوح بالكاميرا مع الفصل الصارم بين:
 * - UUID الحقيقي للبطاقة (cardUuidCandidate فقط لحين تحقق الخادم).
 * - QR token الخام (بما فيه الرمز المكون من 64 خانة Hex) — لا يُعامل أبدًا كـ UUID.
 * - رابط URL أو JSON يحتوي على token أو UUID.
 *
 * ملاحظة أمنية:
 * لا تعيد هذه الدالة أي قيمة باسم qrCardId، ولا يجوز تمرير ناتجها مباشرةً
 * إلى restaurant_tables.qr_card_id قبل التحقق المركزي عبر validate_restaurant_table_qr_scan.
 */
export function parseScannedQrPayload(rawText: string | null | undefined): ParsedQrCard {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (!trimmed) {
    return { ok: false, error: 'كود QR الممسوح فارغ أو غير مقروء.' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return { ok: false, error: 'محتوى كود QR غير مدعوم لأسباب أمنية.' };
  }

  // 1) JSON يحتوي على token أو card_id
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const rawTokenCandidate = obj.qr_token ?? obj.token;
      const rawIdCandidate = obj.qr_card_id ?? obj.card_id ?? obj.id;

      if (typeof rawTokenCandidate === 'string' && rawTokenCandidate.trim()) {
        const cls = classifySingleValue(rawTokenCandidate);
        if ('error' in cls) return { ok: false, error: cls.error };
        return {
          ok: true,
          rawPayload: trimmed,
          cardUuidCandidate: null,
          qrToken: cls.kind === 'raw_token' ? cls.token : null,
          kind: 'json_payload',
        };
      }

      if (typeof rawIdCandidate === 'string' && rawIdCandidate.trim()) {
        const cls = classifySingleValue(rawIdCandidate);
        if ('error' in cls) return { ok: false, error: cls.error };
        return {
          ok: true,
          rawPayload: trimmed,
          cardUuidCandidate: cls.uuid,
          qrToken: cls.token,
          kind: 'json_payload',
        };
      }

      return {
        ok: false,
        error: 'بيانات QR (JSON) لا تحتوي على معرّف أو رمز بطاقة صالح.',
      };
    } catch {
      return { ok: false, error: 'صيغة بيانات QR (JSON) غير صالحة.' };
    }
  }

  // 2) رابط HTTP(S) يحتوي على token أو UUID في query أو المسار
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      const url = new URL(trimmed);

      for (const param of ['token', 'qr_token', 'qr', 'code']) {
        const val = url.searchParams.get(param)?.trim();
        if (val) {
          const cls = classifySingleValue(val);
          if ('error' in cls) return { ok: false, error: cls.error };
          return {
            ok: true,
            rawPayload: trimmed,
            cardUuidCandidate: cls.uuid,
            qrToken: cls.token,
            kind: cls.kind === 'uuid' ? 'url_with_uuid' : 'url_with_token',
          };
        }
      }

      for (const param of ['qr_card_id', 'card_id', 'card', 'id']) {
        const val = url.searchParams.get(param)?.trim();
        if (val) {
          const cls = classifySingleValue(val);
          if ('error' in cls) return { ok: false, error: cls.error };
          return {
            ok: true,
            rawPayload: trimmed,
            cardUuidCandidate: cls.uuid,
            qrToken: cls.token,
            kind: cls.kind === 'uuid' ? 'url_with_uuid' : 'url_with_token',
          };
        }
      }

      const pathUuid = url.pathname.match(EMBEDDED_UUID_REGEX);
      if (pathUuid?.[0] && STRICT_UUID_REGEX.test(pathUuid[0])) {
        return {
          ok: true,
          rawPayload: trimmed,
          cardUuidCandidate: pathUuid[0].toLowerCase(),
          qrToken: null,
          kind: 'url_with_uuid',
        };
      }

      const segments = url.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      const lastSegment = segments[segments.length - 1];
      if (lastSegment) {
        const cls = classifySingleValue(lastSegment);
        if ('error' in cls) return { ok: false, error: cls.error };
        return {
          ok: true,
          rawPayload: trimmed,
          cardUuidCandidate: cls.uuid,
          qrToken: cls.token,
          kind: cls.kind === 'uuid' ? 'url_with_uuid' : 'url_with_token',
        };
      }

      return {
        ok: false,
        error: 'لم يتم العثور على رمز أو معرّف بطاقة QR داخل الرابط الممسوح.',
      };
    } catch {
      return { ok: false, error: 'صيغة الرابط داخل كود QR غير صالحة.' };
    }
  }

  // 3) قيمة مباشرة (UUID أو رمز خام مثل 64 خانة Hex أو كود نصي آمن)
  const cls = classifySingleValue(trimmed);
  if ('error' in cls) {
    return { ok: false, error: cls.error };
  }

  return {
    ok: true,
    rawPayload: trimmed,
    cardUuidCandidate: cls.uuid,
    qrToken: cls.token,
    kind: cls.kind,
  };
}
