import { parseScannedQrCardId } from '../utils/qrCardParser';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} | expected=${String(expected)} actual=${String(actual)}`);
  }
}

function runQrParserTests(): void {
  const results: string[] = [];
  const sampleUuid = '550e8400-e29b-41d4-a716-446655440000';

  // 1. UUID مباشر
  const r1 = parseScannedQrCardId(sampleUuid.toUpperCase());
  assertEqual(r1.ok, true, 'direct uuid must succeed');
  assertEqual(r1.qrCardId, sampleUuid, 'uuid lowercased');
  results.push('PASS #1: استخراج UUID مباشر');

  // 2. رابط يحتوي على qr_card_id في query string
  const r2 = parseScannedQrCardId(`https://qreza.app/menu?qr_card_id=${sampleUuid}&v=1`);
  assertEqual(r2.ok, true, 'query param url must succeed');
  assertEqual(r2.qrCardId, sampleUuid, 'query param extracted');
  results.push('PASS #2: استخراج qr_card_id من query string');

  // 3. رابط يحتوي على UUID في المسار
  const r3 = parseScannedQrCardId(`https://qreza.app/q/${sampleUuid}`);
  assertEqual(r3.ok, true, 'path uuid url must succeed');
  assertEqual(r3.qrCardId, sampleUuid, 'path uuid extracted');
  results.push('PASS #3: استخراج UUID من مسار الرابط');

  // 4. JSON يحتوي على qr_card_id
  const r4 = parseScannedQrCardId(JSON.stringify({ qr_card_id: sampleUuid, service: 'restaurant' }));
  assertEqual(r4.ok, true, 'json payload must succeed');
  assertEqual(r4.qrCardId, sampleUuid, 'json qr_card_id extracted');
  results.push('PASS #4: استخراج qr_card_id من JSON');

  // 5. كود نصي آمن
  const r5 = parseScannedQrCardId('QR_REST_CARD_00123');
  assertEqual(r5.ok, true, 'safe code must succeed');
  assertEqual(r5.qrCardId, 'QR_REST_CARD_00123', 'safe code extracted');
  results.push('PASS #5: قبول كود كارت QR نصي آمن');

  // 6. رفض القيم الفارغة والخطرة
  assertEqual(parseScannedQrCardId('').ok, false, 'empty rejected');
  assertEqual(parseScannedQrCardId('   ').ok, false, 'whitespace rejected');
  assertEqual(parseScannedQrCardId('javascript:alert(1)').ok, false, 'javascript rejected');
  assertEqual(parseScannedQrCardId('data:text/html,<script>x</script>').ok, false, 'data rejected');
  assertEqual(parseScannedQrCardId('ab').ok, false, 'too short rejected');
  results.push('PASS #6: رفض القيم الفارغة والقصيرة والروابط الخطرة');

  for (const line of results) console.log(line);
  console.log(`SUMMARY: ${results.length}/${results.length} passed`);
}

runQrParserTests();
