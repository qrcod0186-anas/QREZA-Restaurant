const UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{6,128}$/;

export interface ParsedQrCard {
  ok: boolean;
  qrCardId?: string;
  error?: string;
}

/**
 * يستخرج معرّف كارت QR المسبق الإصدار (qr_card_id) من نص الكود الممسوح بالكاميرا:
 * - يدعم UUID مباشر.
 * - يدعم رابط URL يحتوي على باراميتر qr_card_id / card_id / card / id أو UUID داخل المسار.
 * - يدعم كود تعريف نصي/رقمي آمن (6 إلى 128 حرفًا).
 * - يرفض القيم الفارغة والروابط الخطرة (javascript: / data:).
 */
export function parseScannedQrCardId(rawText: string | null | undefined): ParsedQrCard {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (!trimmed) {
    return { ok: false, error: 'كود QR الممسوح فارغ أو غير مقروء.' };
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:')) {
    return { ok: false, error: 'محتوى كود QR غير مدعوم لأسباب أمنية.' };
  }

  // 1) UUID مباشر
  if (new RegExp(`^${UUID_REGEX.source}$`, 'i').test(trimmed)) {
    return { ok: true, qrCardId: trimmed.toLowerCase() };
  }

  // 2) JSON يحتوي على qr_card_id أو card_id
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate = obj.qr_card_id ?? obj.card_id ?? obj.id;
      if (typeof candidate === 'string' && candidate.trim()) {
        return parseScannedQrCardId(candidate);
      }
    } catch {
      // ليست بنية JSON صالحة؛ نتابع الفحص كرابط أو نص
    }
  }

  // 3) رابط URL
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      const url = new URL(trimmed);
      for (const param of ['qr_card_id', 'card_id', 'card', 'id']) {
        const val = url.searchParams.get(param)?.trim();
        if (val) {
          const parsed = parseScannedQrCardId(val);
          if (parsed.ok) return parsed;
        }
      }
      const pathUuid = url.pathname.match(UUID_REGEX);
      if (pathUuid?.[0]) {
        return { ok: true, qrCardId: pathUuid[0].toLowerCase() };
      }
      const segments = url.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      const lastSegment = segments[segments.length - 1];
      if (lastSegment && SAFE_ID_REGEX.test(lastSegment)) {
        return { ok: true, qrCardId: lastSegment };
      }
      return {
        ok: false,
        error: 'لم يتم العثور على معرّف كارت QR (qr_card_id) داخل الرابط الممسوح.',
      };
    } catch {
      return { ok: false, error: 'صيغة الرابط داخل كود QR غير صالحة.' };
    }
  }

  // 4) UUID مضمّن داخل نص
  const embeddedUuid = trimmed.match(UUID_REGEX);
  if (embeddedUuid?.[0]) {
    return { ok: true, qrCardId: embeddedUuid[0].toLowerCase() };
  }

  // 5) كود نصي آمن مباشر
  if (SAFE_ID_REGEX.test(trimmed)) {
    return { ok: true, qrCardId: trimmed };
  }

  return {
    ok: false,
    error: 'الكود الممسوح لا يحتوي على معرّف كارت QR صالح.',
  };
}
