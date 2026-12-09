import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const appURL = `http://127.0.0.1:4174${basePath}`;

async function addLocalReportFixture(page) {
  await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('MedInspectionLocalDB');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const timestamp = '2026-11-10T10:00:00.000Z';
    const shipmentId = 'report-e2e-shipment';
    const transaction = database.transaction(['shipments', 'fieldInspections', 'warehouseInspections'], 'readwrite');
    transaction.objectStore('shipments').put({
      id: shipmentId,
      localReference: 'LOCAL-REPORT-001',
      externalReference: 'EXT-REPORT-001',
      department: 'medicines',
      submissionDate: '2026-11-10',
      entityName: 'Fixture importer',
      licenseNo: 'LIC-REPORT-001',
      supplierName: 'Fixture supplier',
      countryOfOrigin: 'Yemen',
      portOfDischarge: 'Aden',
      customsDecNo: 'CUS-REPORT-001',
      approvalNo: 'APP-REPORT-001',
      lcNumber: '',
      bankName: '',
      qualityCert: '',
      calibrationReq: '',
      materialCategory: '',
      precursorControl: '',
      cotoRef: '',
      mohMemoNo: '',
      mohMemoDate: '',
      ncgsRef: '',
      clearingAgent: '',
      nonCommercialPledge: false,
      inspectionRoute: '',
      routeNotes: '',
      workflowStatus: 'draft',
      workflow: {},
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    transaction.objectStore('fieldInspections').put({
      shipmentId, inspectorName: '', representativeName: '', gps: null, notes: '', seizureNo: '',
      seizureReason: '', seizureLocation: '', temporarySealNo: '', updatedAt: timestamp,
    });
    transaction.objectStore('warehouseInspections').put({
      shipmentId, context: 'licensed_importer_warehouse', arrivalDate: '', receiptConfirmed: null,
      temporarySealIntact: null, storageCompliant: null, warehouseTempC: null, distributionPlanVerified: null,
      quarantineZoneAssigned: null, receivedQuantities: {}, notes: '', updatedAt: timestamp,
    });
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  });
}

test('reports center reads local records, traces a metric, and opens the source workflow', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'لوحة المتابعة' })).toBeVisible();
  await addLocalReportFixture(page);

  await page.getByRole('button', { name: 'التقارير والتحليلات' }).click();
  await expect(page.getByRole('heading', { name: 'التقارير والتحليلات', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'النظرة التنفيذية', level: 2 })).toBeVisible();
  await expect(page.getByText('محلي · بلا مزامنة')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'وحدات التقارير' }).getByRole('button')).toHaveCount(13);

  await page.getByRole('button', { name: /عرض مصادر المعاملات المسجلة/ }).click();
  const trace = page.locator('.report-trace-panel');
  await expect(trace.getByRole('heading', { name: 'المعاملات المسجلة' })).toBeVisible();
  await expect(trace.getByText('LOCAL-REPORT-001').first()).toBeVisible();
  await expect(trace.getByText('Fixture importer').first()).toBeVisible();
  await expect(trace.getByText('LIC-REPORT-001').first()).toBeVisible();
  await trace.getByRole('button', { name: /فتح المعاملة المرتبطة/ }).click();
  await expect(page.getByRole('heading', { name: 'تفاصيل المعاملة' })).toBeVisible();
  const breadcrumbs = page.locator('.breadcrumbs');
  await breadcrumbs.getByRole('button', { name: 'التقارير والتحليلات' }).click();
  await expect(page.getByRole('heading', { name: 'النظرة التنفيذية', level: 2 })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('interactive charts trace filtered rows and preserve report module and filters on return', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await addLocalReportFixture(page);
  await page.getByRole('button', { name: 'التقارير والتحليلات' }).click();

  const modules = page.getByRole('navigation', { name: 'وحدات التقارير' });
  await modules.getByRole('button', { name: 'التسجيل والشحن' }).click();
  const filters = page.locator('.report-filters-panel');
  await filters.getByLabel('الجهة').fill('Fixture importer');
  await filters.getByRole('button', { name: 'تطبيق المرشحات' }).click();
  await expect(filters.getByText('الجهة: Fixture importer')).toBeVisible();

  const departmentBar = page.getByRole('button', { name: /عرض سجلات قسم الأدوية البشرية في المعاملات بحسب القسم/ });
  await expect(departmentBar).toBeVisible();
  await departmentBar.click();
  const trace = page.locator('.report-trace-panel');
  await expect(trace.getByRole('heading', { name: /المعاملات بحسب القسم/ })).toBeVisible();
  await expect(trace.getByText('LOCAL-REPORT-001').first()).toBeVisible();
  await trace.getByRole('button', { name: /فتح المعاملة المرتبطة/ }).click();
  await expect(page.getByRole('heading', { name: 'تفاصيل المعاملة' })).toBeVisible();

  await page.locator('.breadcrumbs').getByRole('button', { name: 'التقارير والتحليلات' }).click();
  await expect(page.getByRole('heading', { name: 'تقارير التسجيل والشحن' })).toBeVisible();
  const returnedFilters = page.locator('.report-filters-panel');
  await expect(returnedFilters.getByText('الجهة: Fixture importer')).toBeVisible();
  await expect(page.getByRole('button', { name: /عرض سجلات قسم الأدوية البشرية في المعاملات بحسب القسم/ })).toBeVisible();
  await expect(page.locator('.report-trace-panel').getByText('LOCAL-REPORT-001').first()).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(page.getByRole('button', { name: /عرض سجلات قسم الأدوية البشرية في المعاملات بحسب القسم/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('report modules expose contextual filters, empty data, and the audit navigation shortcut', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'التقارير والتحليلات' }).click();

  const modules = page.getByRole('navigation', { name: 'وحدات التقارير' });
  await modules.getByRole('button', { name: 'التفتيش الميداني' }).click();
  await expect(page.getByRole('heading', { name: 'تقارير التفتيش الميداني' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تطبيق المرشحات' })).toBeVisible();
  await expect(page.getByText('لا توجد محاضر تفتيش مطابقة.')).toBeVisible();

  await page.getByRole('button', { name: 'سجل النشاط والتدقيق' }).click();
  await expect(page.getByRole('heading', { name: 'سجل النشاط والتدقيق', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'سجل التدقيق المحلي' })).toBeVisible();
  await expect(page.getByText('لا توجد أحداث تدقيق مطابقة.')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('local report exports include BOM, filtered scope, all 13 default modules, and isolated print views', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await addLocalReportFixture(page);
  await page.getByRole('button', { name: 'التقارير والتحليلات' }).click();

  const modules = page.getByRole('navigation', { name: 'وحدات التقارير' });
  await modules.getByRole('button', { name: 'التسجيل والشحن' }).click();
  const filters = page.locator('.report-filters-panel');
  await filters.getByLabel('الجهة').fill('Fixture importer');
  await filters.getByRole('button', { name: 'تطبيق المرشحات' }).click();
  await expect(filters.getByText('الجهة: Fixture importer')).toBeVisible();
  await page.context().setOffline(true);

  const filteredDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV النتائج الحالية' }).click();
  const filteredDownload = await filteredDownloadPromise;
  const filteredBytes = await readFile(await filteredDownload.path());
  expect(filteredBytes.subarray(0, 3)).toEqual(Buffer.from([0xEF, 0xBB, 0xBF]));
  const filteredCsv = filteredBytes.toString('utf8');
  expect(filteredDownload.suggestedFilename()).toMatch(/-filtered-\d+-[^/]+-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(filteredCsv).toContain('Fixture importer');
  expect(filteredCsv).toContain('LOCAL-REPORT-001');
  expect(filteredCsv).toContain('"الجهة"');

  const allCsvPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV الوحدات الـ13' }).click();
  const allCsvDownload = await allCsvPromise;
  const allCsv = (await readFile(await allCsvDownload.path())).toString('utf8');
  expect(allCsvDownload.suggestedFilename()).toMatch(/all-modules-\d{4}-\d{2}-\d{2}\.csv$/);
  for (const moduleId of [
    'executive', 'registration', 'field-inspection', 'warehouse', 'laboratory', 'release',
    'department-medicines', 'department-medical-supplies', 'department-raw-materials',
    'department-organizations', 'audit', 'imports', 'data-integrity',
  ]) expect(allCsv).toContain(moduleId);

  const jsonPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON تحليلي شامل' }).click();
  const jsonDownload = await jsonPromise;
  const jsonText = (await readFile(await jsonDownload.path())).toString('utf8');
  expect(jsonDownload.suggestedFilename()).toMatch(/analysis-all-modules-\d{4}-\d{2}-\d{2}\.json$/);
  const analysis = JSON.parse(jsonText);
  expect(analysis.format).toBe('inspection-report-analysis');
  expect(analysis.modules).toHaveLength(13);
  expect(analysis.disclaimer).toContain('ليس نسخة احتياطية');

  await page.evaluate(() => {
    window.__reportPrintCalls = 0;
    window.print = () => { window.__reportPrintCalls += 1; };
  });
  await page.getByRole('button', { name: 'طباعة الوحدة الحالية' }).click();
  await expect.poll(() => page.evaluate(() => window.__reportPrintCalls)).toBe(1);
  let printView = page.locator('.report-print-view');
  await expect(printView).toBeAttached();
  await expect(printView.locator('.report-print-module')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(printView).toHaveCSS('display', 'block');
  expect(await printView.getAttribute('dir')).toBe('rtl');
  expect(await printView.getAttribute('lang')).toBe('ar');
  await expect(page.locator('.app-sidebar')).not.toBeVisible();
  await expect(page.locator('.report-export-panel')).not.toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(printView).not.toBeAttached();

  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'طباعة التقرير الشامل' }).click();
  await expect.poll(() => page.evaluate(() => window.__reportPrintCalls)).toBe(2);
  printView = page.locator('.report-print-view');
  await expect(printView).toBeAttached();
  await expect(printView.locator('.report-print-module')).toHaveCount(13);
  await expect(printView).toContainText('لا يوجد مرشح موحّد بين الوحدات');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(printView).not.toBeAttached();
  await page.context().setOffline(false);
  expect(pageErrors).toEqual([]);
});
