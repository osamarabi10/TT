import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function createEclatContext(mockRpc = async () => ({ data: null, error: null })) {
  const window = {
    addEventListener: () => {},
    supabase: {
      createClient: () => ({
        from: () => ({
          select: () => ({
            order: () => Promise.resolve({ data: [], error: null }),
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
          }),
        }),
        rpc: mockRpc,
        storage: {
          from: () => ({
            upload: () => Promise.resolve({ data: {}, error: null }),
            getPublicUrl: (p) => ({ data: { publicUrl: 'https://example.com/' + p } }),
          }),
        },
      }),
    },
  };
  const code = fs.readFileSync(new URL('../data.js', import.meta.url), 'utf8');
  vm.runInNewContext(code, { window, console, setTimeout, clearTimeout, Date, Math, Number, String, Array, Object, JSON, Promise, Error });
  return window.ECLAT;
}

test('Security: esc() neutralizes XSS payloads', () => {
  const L = createEclatContext();
  const payload = `<script>alert("xss")</script><img src=x onerror='steal()'>&`;
  const escaped = L.esc(payload);
  assert.equal(
    escaped,
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&lt;img src=x onerror=&#39;steal()&#39;&gt;&amp;'
  );
  assert.ok(!escaped.includes('<script>'));
});

test('Pricing & Timezone: onSale() and effPrice() respect sale end dates in Jerusalem time', () => {
  const L = createEclatContext();
  const today = L.today();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);

  const activeSale = { price: 50, salePrice: 35, saleEnds: '2099-12-31' };
  assert.equal(L.onSale(activeSale), true);
  assert.equal(L.effPrice(activeSale), 35);

  const expiredSale = { price: 50, salePrice: 35, saleEnds: '2020-01-01' };
  assert.equal(L.onSale(expiredSale), false);
  assert.equal(L.effPrice(expiredSale), 50);

  const invalidSale = { price: 50, salePrice: 60, saleEnds: '' };
  assert.equal(L.onSale(invalidSale), false);
  assert.equal(L.effPrice(invalidSale), 50);
});

test('Inventory: optStock() sums option stock or falls back to base stock', () => {
  const L = createEclatContext();
  assert.equal(L.optStock({ stock: 12, options: [] }), 12);
  assert.equal(
    L.optStock({
      stock: 99,
      options: [
        { name: 'Size 6', stock: 3 },
        { name: 'Size 7', stock: 5 },
      ],
    }),
    8
  );
});

test('Resilience: withRetry() retries transient network failures with exponential backoff and does not retry business errors', async () => {
  let attempts = 0;
  const L = createEclatContext(async (fnName, args) => {
    attempts++;
    if (fnName === 'check_promo' && attempts < 2) {
      return { data: null, error: new Error('Failed to fetch network') };
    }
    if (fnName === 'place_order' && args.p_extra.failBusiness) {
      return { data: null, error: new Error('Product not available') };
    }
    return { data: { ok: true, attempts }, error: null };
  });

  const promoRes = await L.checkPromo('WELCOME10');
  assert.equal(promoRes.ok, true);
  assert.equal(attempts, 2);

  attempts = 0;
  await assert.rejects(
    () => L.placeOrder([], {}, null, 'online', { idempotencyKey: 'idem-1', failBusiness: true }),
    /Product not available/
  );
  assert.equal(attempts, 1, 'Business logic errors must not be retried');
});

test('Back Office: oneYear(), fiveYears() and toggleCancelOrder() work cleanly', async () => {
  let calledRpc = null;
  const L = createEclatContext(async (fnName, args) => {
    calledRpc = { fnName, args };
    return { data: { id: args.p_order, status: args.p_status }, error: null };
  });
  const today = L.today();
  const nextYear = L.oneYear();
  const inFiveYears = L.fiveYears();
  assert.match(nextYear, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(inFiveYears, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(Number(nextYear.slice(0, 4)), Number(today.slice(0, 4)) + 1);
  assert.equal(Number(inFiveYears.slice(0, 4)), Number(today.slice(0, 4)) + 5);

  const res = await L.toggleCancelOrder('ECLAT-1001', 'Cancelled');
  assert.equal(calledRpc.fnName, 'toggle_cancel_order');
  assert.equal(calledRpc.args.p_order, 'ECLAT-1001');
  assert.equal(calledRpc.args.p_status, 'Cancelled');
  assert.equal(res.status, 'Cancelled');
});

test('Syntax & Integrity: app.js, admin.js, data.js, and sw.js parse without syntax errors and contain no inline modal onclicks', () => {
  for (const file of ['data.js', 'app.js', 'admin.js', 'sw.js', 'i18n.js', 'policies-he.js']) {
    const src = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.doesNotThrow(() => new vm.Script(src, { filename: file }), `${file} should have valid JS syntax`);
    if (file === 'admin.js' || file === 'app.js') {
      assert.ok(!src.includes("onclick=\"document.getElementById('modal')"), `${file} should not use inline modal onclick handlers`);
    }
    if (file === 'admin.js') {
      assert.ok(!src.includes('mfa.enroll'), 'admin.js should remain simple for the shop owner without 2FA UI');
      assert.ok(src.includes('id="iq"') && src.includes('id="oq"') && src.includes('id="cq"'), 'admin.js should include search inputs for Inventory, Orders, and Customers');
      assert.ok(src.includes('toCollect(o)'), 'admin.js WhatsApp messages should use net amount to collect');
    }
  }
});

test('Security Headers: vercel.json defines CSP, X-Frame-Options, nosniff, and HSTS', () => {
  const vercel = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const rootHeaders = vercel.headers.find((h) => h.source === '/(.*)');
  assert.ok(rootHeaders, 'Root headers rule exists');
  const map = Object.fromEntries(rootHeaders.headers.map((h) => [h.key, h.value]));
  assert.equal(map['X-Frame-Options'], 'DENY');
  assert.equal(map['X-Content-Type-Options'], 'nosniff');
  assert.ok(map['Content-Security-Policy'].includes("frame-ancestors 'none'"));
  assert.ok(map['Content-Security-Policy'].includes('upgrade-insecure-requests'));
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(map['Content-Security-Policy']), 'script-src must not allow unsafe-inline');
  assert.ok(!map['Content-Security-Policy'].includes(' https:;'), 'CSP img-src should not allow wildcard https:');
  assert.ok(map['Strict-Transport-Security'].includes('max-age='));
  const htmlHeaders = vercel.headers.find((h) => h.source === '/(admin.html|index.html)?');
  assert.ok(htmlHeaders && htmlHeaders.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('no-cache')));
  for (const fn of ['team-user', 'push']) {
    const fnSrc = fs.readFileSync(new URL(`../supabase/functions/${fn}/index.ts`, import.meta.url), 'utf8');
    assert.ok(!fnSrc.includes('"Access-Control-Allow-Origin": "*"'), `${fn} should restrict CORS origin`);
  }
  for (const html of ['index.html', 'admin.html']) {
    const htmlSrc = fs.readFileSync(new URL(`../${html}`, import.meta.url), 'utf8');
    assert.ok(htmlSrc.includes('integrity="sha384-'), `${html} should include SRI integrity on CDN script`);
  }
  const wf = fs.readFileSync(new URL('../.github/workflows/ci-and-backup.yml', import.meta.url), 'utf8');
  assert.ok(wf.includes('inventory_batches'), 'Nightly backup workflow must include inventory_batches');
  assert.ok(fs.existsSync(new URL('../docs/ISO27001_ISMS_ECLAT.md', import.meta.url)));
  assert.ok(fs.existsSync(new URL('../docs/ISO27001_2022_SOA_ASSETS_BCDR.md', import.meta.url)));
  const admSrc = fs.readFileSync(new URL('../admin.js', import.meta.url), 'utf8');
  assert.ok(admSrc.includes('minlength="8"'), 'Team password input should enforce min 8 characters');
});
