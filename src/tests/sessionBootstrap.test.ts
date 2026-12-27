import assert from 'node:assert/strict';
import type { RestaurantAccountSummary } from '../types/auth';
import { runSplashSessionBootstrap } from '../utils/sessionBootstrap';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const makeAccount = (status: RestaurantAccountSummary['status']): RestaurantAccountSummary => ({
  id: 'rest-1',
  ownerUserId: 'user-1',
  restaurantName: 'مطعم الاختبار',
  ownerName: 'مالك الاختبار',
  email: 'owner@test.local',
  phone: '0500000000',
  address: 'الرياض',
  status,
  isPreviewOnly: false,
});

async function runTests() {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  await test('fast session check still waits at least minDurationMs', async () => {
    const start = Date.now();
    let extended = false;
    const outcome = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 120,
      timeoutMs: 1000,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      onMinDurationElapsed: () => {
        extended = true;
      },
      getCurrentAccount: async () => {
        await sleep(10);
        return { ok: true, data: makeAccount('approved') };
      },
    });
    const elapsed = Date.now() - start;
    assert.equal(outcome.status, 'authenticated_approved');
    assert.equal(extended, true);
    assert.ok(elapsed >= 105, `Expected elapsed >= 105ms, got ${elapsed}ms`);
  });

  await test('slow session check extends splash beyond minDurationMs until completion', async () => {
    const start = Date.now();
    let extendedAt = 0;
    const outcome = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 80,
      timeoutMs: 1000,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      onMinDurationElapsed: () => {
        extendedAt = Date.now() - start;
      },
      getCurrentAccount: async () => {
        await sleep(220);
        return { ok: true, data: null };
      },
    });
    const elapsed = Date.now() - start;
    assert.equal(outcome.status, 'unauthenticated');
    assert.ok(extendedAt >= 65, `Expected onMinDurationElapsed around 80ms, got ${extendedAt}ms`);
    assert.ok(elapsed >= 205, `Expected total wait >= 205ms, got ${elapsed}ms`);
  });

  await test('hanging session check hits timeoutMs and returns TIMEOUT error with Arabic reason', async () => {
    const start = Date.now();
    const outcome = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 60,
      timeoutMs: 180,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => {
        await sleep(1500);
        return { ok: true, data: makeAccount('approved') };
      },
    });
    const elapsed = Date.now() - start;
    assert.equal(outcome.status, 'error');
    if (outcome.status === 'error') {
      assert.equal(outcome.errorCode, 'TIMEOUT');
      assert.ok(outcome.reason.includes('مهلة'));
    }
    assert.ok(elapsed < 600, `Expected timeout to return promptly, got ${elapsed}ms`);
  });

  await test('offline detection stops session check and returns OFFLINE after minDurationMs', async () => {
    let called = false;
    const start = Date.now();
    const outcome = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 80,
      timeoutMs: 1000,
      isOnline: () => false,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => {
        called = true;
        return { ok: true, data: null };
      },
    });
    const elapsed = Date.now() - start;
    assert.equal(called, false);
    assert.equal(outcome.status, 'error');
    if (outcome.status === 'error') {
      assert.equal(outcome.errorCode, 'OFFLINE');
      assert.ok(outcome.reason.includes('إنترنت'));
    }
    assert.ok(elapsed >= 65);
  });

  await test('network failure and thrown errors return clear error outcomes', async () => {
    const networkRes = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 0,
      timeoutMs: 500,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => ({
        ok: false,
        errorCode: 'NETWORK_ERROR',
        message: 'تعذر الوصول للخادم',
      }),
    });
    assert.equal(networkRes.status, 'error');
    if (networkRes.status === 'error') {
      assert.equal(networkRes.errorCode, 'NETWORK_ERROR');
      assert.equal(networkRes.reason, 'تعذر الوصول للخادم');
    }

    const thrownRes = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 0,
      timeoutMs: 500,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => {
        throw new Error('unexpected auth failure');
      },
    });
    assert.equal(thrownRes.status, 'error');
    if (thrownRes.status === 'error') {
      assert.equal(thrownRes.errorCode, 'AUTH_CHECK_FAILED');
      assert.equal(thrownRes.reason, 'unexpected auth failure');
    }

    const thrownNetRes = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 0,
      timeoutMs: 500,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => {
        throw new Error('Failed to fetch');
      },
    });
    assert.equal(thrownNetRes.status, 'error');
    if (thrownNetRes.status === 'error') {
      assert.equal(thrownNetRes.errorCode, 'NETWORK_ERROR');
    }
  });

  await test('routes pending status, profile_missing, unauthenticated, and unconfigured properly', async () => {
    const pendingRes = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 0,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => ({ ok: true, data: makeAccount('pending') }),
    });
    assert.equal(pendingRes.status, 'authenticated_status');

    const missingRes = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 0,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => ({
        ok: false,
        errorCode: 'RESTAURANT_PROFILE_MISSING',
        message: 'missing',
      }),
    });
    assert.equal(missingRes.status, 'profile_missing');

    const unauthRes = await runSplashSessionBootstrap({
      isConfigured: true,
      minDurationMs: 0,
      isOnline: () => true,
      canAccessDashboard: (a) => a?.status === 'approved',
      getCurrentAccount: async () => ({ ok: true, data: null }),
    });
    assert.equal(unauthRes.status, 'unauthenticated');

    const unconfiguredRes = await runSplashSessionBootstrap({
      isConfigured: false,
      minDurationMs: 40,
      isOnline: () => true,
      canAccessDashboard: () => false,
      getCurrentAccount: async () => {
        throw new Error('should not be called');
      },
    });
    assert.equal(unconfiguredRes.status, 'unauthenticated');
  });

  console.log(`\nAll ${passed} sessionBootstrap tests passed.`);
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
