import { test, expect } from '@playwright/test';

const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const pagesURL = `http://127.0.0.1:4174${basePath}`;
const devURL = 'http://127.0.0.1:5173/';

test('PWA shell and IndexedDB remain usable after a real browser network interruption', async ({ page, context }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const response = await page.goto(pagesURL, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'منظومة الرقابة والتفتيش الدوائي' })).toBeVisible();
  await expect(page.getByText('لا توجد معاملات مسجلة حتى الآن')).toBeVisible();

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBe(`${basePath}manifest.webmanifest`);
  const manifest = await page.evaluate(async (href) => (await fetch(href)).json(), manifestHref);
  expect(manifest.lang).toBe('ar');
  expect(manifest.dir).toBe('rtl');
  expect(new URL(manifest.scope, new URL(manifestHref, pagesURL)).pathname).toBe(basePath);

  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const worker = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    const cache = await caches.open('med-inspection-shell-v1');
    const requests = await cache.keys();
    return {
      scope: registration?.scope,
      scriptURL: registration?.active?.scriptURL,
      cacheExists: keys.includes('med-inspection-shell-v1'),
      cachedUrls: requests.map((request) => new URL(request.url).pathname),
    };
  });
  expect(new URL(worker.scope).pathname).toBe(basePath);
  expect(new URL(worker.scriptURL).pathname).toBe(`${basePath}sw.js`);
  expect(worker.cacheExists).toBe(true);
  expect(worker.cachedUrls).toContain(`${basePath}index.html`);
  expect(worker.cachedUrls.some((url) => /ReportsCenter-[^/]+\.js$/.test(url))).toBe(true);
  expect(worker.cachedUrls.some((url) => url.endsWith('.woff2'))).toBe(true);
  expect(worker.cachedUrls).toContain(`${basePath}fonts/Cairo-OFL-1.1.txt`);

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(page.getByRole('heading', { name: 'منظومة الرقابة والتفتيش الدوائي' })).toBeVisible();
  await expect(page.getByText('لا توجد معاملات مسجلة حتى الآن')).toBeVisible();
  await page.getByRole('button', { name: 'التقارير والتحليلات' }).click();
  await expect(page.getByRole('heading', { name: 'النظرة التنفيذية', level: 2 })).toBeVisible();
  await expect(page.getByText('محلي · بلا مزامنة')).toBeVisible();
  const bundledFontsReady = await page.evaluate(async () => {
    const sample = 'الرقابة 0123456789 Cairo č';
    const cairoFaces = await document.fonts.load('700 16px Cairo', sample);
    const notoFaces = await document.fonts.load('400 16px "Noto Sans Arabic"', 'الرقابة');
    await document.fonts.ready;
    return {
      cairoReady: document.fonts.check('700 16px Cairo', sample),
      cairoFaceCount: cairoFaces.length,
      notoFallbackReady: document.fonts.check('400 16px "Noto Sans Arabic"', 'الرقابة'),
      notoFaceCount: notoFaces.length,
    };
  });
  expect(bundledFontsReady.cairoReady).toBe(true);
  expect(bundledFontsReady.cairoFaceCount).toBeGreaterThanOrEqual(2);
  expect(bundledFontsReady.notoFallbackReady).toBe(true);
  expect(bundledFontsReady.notoFaceCount).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
  await context.setOffline(false);
});

test('real Chromium Blob backup JSON round-trip restores an attachment through IndexedDB', async ({ page }) => {
  await page.goto(devURL, { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const [{ InspectionDatabase }, { createEmptyAggregate }, { makeId }, { exportDatabaseSnapshot, restoreDatabaseSnapshot }] = await Promise.all([
      import('/src/db/database.ts'),
      import('/src/domain/createAggregate.ts'),
      import('/src/utils/id.ts'),
      import('/src/db/repository.ts'),
    ]);

    const suffix = crypto.randomUUID();
    const source = new InspectionDatabase(`BrowserBlobBackupSource-${suffix}`);
    const target = new InspectionDatabase(`BrowserBlobBackupTarget-${suffix}`);
    try {
      await source.open();
      await target.open();
      const aggregate = createEmptyAggregate('medicines');
      aggregate.shipment.entityName = 'جهة اختبار محلية';
      aggregate.shipment.supplierName = 'مورد اختبار محلي';
      const content = 'مرفق فحص حقيقي — Blob ✓';
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const document = {
        id: makeId('document'),
        shipmentId: aggregate.shipment.id,
        name: 'browser-evidence.txt',
        mimeType: blob.type,
        sizeBytes: blob.size,
        addedAt: new Date().toISOString(),
        blob,
      };
      await source.transaction('rw', source.tables, async () => {
        await source.shipments.add(aggregate.shipment);
        await source.fieldInspections.add(aggregate.fieldInspection);
        await source.warehouseInspections.add(aggregate.warehouseInspection);
        await source.shippingDocuments.add(document);
      });

      const exported = await exportDatabaseSnapshot(source);
      const fileCompatibleJson = JSON.stringify(exported);
      const parsedBackup = JSON.parse(fileCompatibleJson);
      await restoreDatabaseSnapshot(parsedBackup, 'replace', target);
      const restored = await target.shippingDocuments.get(document.id);
      if (!restored) throw new Error('The attachment was missing after restore.');
      return {
        content: await restored.blob.text(),
        mimeType: restored.blob.type,
        byteLength: restored.blob.size,
        expectedByteLength: blob.size,
        restoredShipments: await target.shipments.count(),
      };
    } finally {
      await source.delete();
      await target.delete();
    }
  });

  expect(result.content).toBe('مرفق فحص حقيقي — Blob ✓');
  expect(result.mimeType).toBe('text/plain;charset=utf-8');
  expect(result.byteLength).toBe(result.expectedByteLength);
  expect(result.restoredShipments).toBe(1);
});
