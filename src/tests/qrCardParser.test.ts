import {
  extractStrictUuid,
  isRawHexToken,
  isValidUuid,
  parseScannedQrPayload,
} from '../utils/qrCardParser';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} | expected=${String(expected)} actual=${String(actual)}`);
  }
}

function runQrParserTests(): void {
  const results: string[] = [];
  const sampleUuid = '550e8400-e29b-41d4-a716-446655440000';
  const sampleHexToken64 = 'a1b2c3d4'.repeat(8); // 64 hex chars

  // 1. UUID مباشر
  const r1 = parseScannedQrPayload(sampleUuid.toUpperCase());
  assertEqual(r1.ok, true, 'direct uuid must succeed');
  assertEqual(r1.kind, 'uuid', 'kind must be uuid');
  assertEqual(r1.cardUuidCandidate, sampleUuid, 'uuid candidate lowercased');
  assertEqual(r1.qrToken, null, 'uuid is not raw token');
  results.push('PASS #1: التعرّف على UUID مباشر كـ cardUuidCandidate فقط');

  // 2. QR token خام مكون من 64 خانة Hex — ممنوع اعتباره UUID
  const r2 = parseScannedQrPayload(sampleHexToken64.toUpperCase());
  assertEqual(r2.ok, true, 'raw 64-hex token accepted as payload for server validation');
  assertEqual(r2.kind, 'raw_token', 'kind must be raw_token');
  assertEqual(r2.cardUuidCandidate, null, '64-hex token must NOT become UUID');
  assertEqual(r2.qrToken, sampleHexToken64, '64-hex token preserved separately');
  assertEqual(isRawHexToken(sampleHexToken64), true, 'isRawHexToken true');
  assertEqual(isValidUuid(sampleHexToken64), false, 'isValidUuid false for 64-hex');
  assertEqual(extractStrictUuid(sampleHexToken64), null, 'extractStrictUuid rejects 64-hex');
  results.push('PASS #2: منع اعتبار QR token الخام (64 خانة Hex) UUID');

  // 3. رابط QR كامل يحتوي على token خام
  const fullUrlWithToken = `https://qreza.app/q?token=${sampleHexToken64}`;
  const r3a = parseScannedQrPayload(fullUrlWithToken);
  assertEqual(r3a.ok, true, 'url with token must succeed');
  assertEqual(r3a.kind, 'url_with_token', 'kind url_with_token');
  assertEqual(r3a.rawPayload, fullUrlWithToken, 'rawPayload kept for central RPC');
  assertEqual(r3a.cardUuidCandidate, null, 'url token must NOT become UUID');
  assertEqual(r3a.qrToken, sampleHexToken64, 'token extracted');

  const fullUrlPathToken = `https://qreza.app/r/${sampleHexToken64}`;
  const r3b = parseScannedQrPayload(fullUrlPathToken);
  assertEqual(r3b.ok, true, 'path token url must succeed');
  assertEqual(r3b.kind, 'url_with_token', 'path token kind');
  assertEqual(r3b.cardUuidCandidate, null, 'path token must NOT become UUID');

  const fullUrlUuid = `https://qreza.app/menu?qr_card_id=${sampleUuid}&v=1`;
  const r3c = parseScannedQrPayload(fullUrlUuid);
  assertEqual(r3c.ok, true, 'url with uuid must succeed');
  assertEqual(r3c.kind, 'url_with_uuid', 'url uuid kind');
  assertEqual(r3c.cardUuidCandidate, sampleUuid, 'url uuid extracted as candidate');
  results.push('PASS #3: دعم روابط QR الكاملة مع التمييز بين token وUUID');

  // 4. UUID غير صالح
  assertEqual(isValidUuid('550e8400-e29b-41d4-a716-zzzzzzzzzzzz'), false, 'bad uuid chars');
  assertEqual(isValidUuid('550e8400-e29b-41d4-a716-44665544000'), false, 'short uuid');
  assertEqual(
    parseScannedQrPayload('550e8400-e29b-41d4-a716-zzzzzzzzzzzz').ok,
    false,
    'malformed uuid rejected',
  );
  assertEqual(
    parseScannedQrPayload(`https://qreza.app/menu?qr_card_id=550e-bad-uuid-value`).ok,
    false,
    'malformed url uuid rejected',
  );
  assertEqual(extractStrictUuid('QR_REST_CARD_00123'), null, 'arbitrary code not UUID');
  results.push('PASS #4: رفض UUID غير الصالح ومنع تحويل الأكواد العشوائية إلى UUID');

  // 5. JSON payload يحتوي على token أو card_id
  const r5a = parseScannedQrPayload(JSON.stringify({ token: sampleHexToken64 }));
  assertEqual(r5a.ok, true, 'json token accepted');
  assertEqual(r5a.cardUuidCandidate, null, 'json token must NOT become UUID');
  assertEqual(r5a.qrToken, sampleHexToken64, 'json token extracted');

  const r5b = parseScannedQrPayload(JSON.stringify({ qr_card_id: sampleUuid }));
  assertEqual(r5b.ok, true, 'json uuid accepted');
  assertEqual(r5b.cardUuidCandidate, sampleUuid, 'json uuid candidate extracted');
  results.push('PASS #5: تحليل JSON مع الفصل بين token وUUID');

  // 6. رفض القيم الفارغة والخطرة
  assertEqual(parseScannedQrPayload('').ok, false, 'empty rejected');
  assertEqual(parseScannedQrPayload('   ').ok, false, 'whitespace rejected');
  assertEqual(parseScannedQrPayload('javascript:alert(1)').ok, false, 'javascript rejected');
  assertEqual(parseScannedQrPayload('data:text/html,<script>x</script>').ok, false, 'data rejected');
  assertEqual(parseScannedQrPayload('vbscript:msgbox(1)').ok, false, 'vbscript rejected');
  assertEqual(parseScannedQrPayload('ab').ok, false, 'too short rejected');
  assertEqual(parseScannedQrPayload('https://qreza.app/').ok, false, 'empty path url rejected');
  results.push('PASS #6: رفض القيم الفارغة والقصيرة والروابط الخطرة');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runQrParserTests();
