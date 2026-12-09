import { test, expect } from '@playwright/test';

const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const appURL = `http://127.0.0.1:4174${basePath}`;

test('dashboard and workflow remain within the viewport across common responsive widths', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'لوحة المتابعة' })).toBeVisible();
  const dashboardWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(dashboardWidth, 'unexpected horizontal overflow on the mobile dashboard').toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'فتح قائمة التنقل' }).click();
  await page.getByRole('complementary', { name: 'القائمة الرئيسية' }).getByRole('button', { name: 'معاملة جديدة' }).click();
  await page.getByRole('dialog', { name: 'إنشاء مسودة محلية جديدة' }).getByRole('button', { name: /الأدوية/ }).click();
  await expect(page.getByRole('heading', { name: 'تفاصيل المعاملة' })).toBeVisible();

  for (const width of [320, 360, 390, 768, 960, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(documentWidth, `unexpected horizontal overflow at ${width}px`).toBeLessThanOrEqual(width);
  }
});

test('real local draft creation, stage gating, autosave, reopen, edit, and delete remain intact', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });

  const sidebar = page.getByRole('complementary', { name: 'القائمة الرئيسية' });
  await sidebar.getByRole('button', { name: 'معاملة جديدة' }).click();
  const newDraftDialog = page.getByRole('dialog', { name: 'إنشاء مسودة محلية جديدة' });
  for (const department of ['الأدوية', 'المستلزمات الطبية', 'المواد الخام', 'المنظمات']) {
    await expect(newDraftDialog.getByRole('button', { name: new RegExp(department) })).toBeVisible();
  }
  await newDraftDialog.getByRole('button', { name: /الأدوية/ }).click();

  await expect(page.getByRole('heading', { name: 'تفاصيل المعاملة' })).toBeVisible();
  const stages = page.getByRole('navigation', { name: 'مراحل المعاملة' });
  const stageOne = stages.getByRole('button', { name: /المرحلة 1: التسجيل/ });
  const stageTwo = stages.getByRole('button', { name: /المرحلة 2: التفتيش الميداني/ });
  await expect(stageOne).toHaveAttribute('aria-current', 'step');
  await expect(stageTwo).toBeDisabled();
  await expect(page.getByRole('progressbar', { name: 'المراحل المعتمدة محلياً' })).toHaveAttribute('aria-valuenow', '0');

  const stageOneErrors = page.locator('#workflow-validation-summary');
  await page.getByRole('button', { name: 'اعتماد التسجيل والمتابعة للمرحلة 2' }).click();
  await expect(stageOneErrors).toBeFocused();
  await expect(stageTwo).toBeDisabled();

  await page.getByLabel('اسم الشركة المستوردة').fill('جهة اختبار المرحلة');
  await page.getByLabel('الشركة المصنّعة / المورد').fill('مورد اختبار المرحلة');
  await page.getByRole('button', { name: 'إضافة صنف / تشغيلة' }).click();
  const itemDialog = page.getByRole('dialog', { name: 'إضافة صنف — الأدوية' });
  await itemDialog.getByLabel('رقم الفاتورة').fill('INV-UI-001');
  await itemDialog.getByLabel('اسم الصنف / الوصف').fill('صنف اختبار محلي');
  await itemDialog.getByLabel('رقم التشغيلة / الدفعة').fill('BATCH-UI-001');
  await itemDialog.getByRole('button', { name: 'حفظ بيانات الصنف' }).click();

  await expect(page.locator('.workflow-title-row .save-indicator')).toHaveText('محفوظ محلياً');
  await expect(stageOneErrors).toHaveCount(0);
  await page.getByRole('button', { name: 'اعتماد التسجيل والمتابعة للمرحلة 2' }).click();
  await expect(stageTwo).toHaveAttribute('aria-current', 'step');
  await expect(stageTwo).toBeEnabled();
  await expect(page.getByRole('progressbar', { name: 'المراحل المعتمدة محلياً' })).toHaveAttribute('aria-valuenow', '1');

  const sampleWaitText = 'تم أخذ عينات وبانتظار فحص المختبر والنتيجة';
  const sampleWaitCheckbox = page.getByRole('checkbox', { name: sampleWaitText });
  await expect(sampleWaitCheckbox).toBeVisible();
  await expect(sampleWaitCheckbox).not.toBeChecked();
  await sampleWaitCheckbox.check();
  await expect(sampleWaitCheckbox).toBeChecked();
  await expect(page.locator('.workflow-title-row .save-indicator')).toHaveText('محفوظ محلياً');
  const samplingState = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('MedInspectionLocalDB');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(['itemInspections', 'laboratoryResults', 'sampleRecords'], 'readonly');
    const readAll = (name) => new Promise((resolve, reject) => {
      const request = transaction.objectStore(name).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const [itemInspections, laboratoryResults, sampleRecords] = await Promise.all([
      readAll('itemInspections'), readAll('laboratoryResults'), readAll('sampleRecords'),
    ]);
    database.close();
    return { itemInspections, laboratoryResults, sampleRecords };
  });
  expect(samplingState.itemInspections).toHaveLength(1);
  expect(samplingState.itemInspections[0].sampleCollected).toBe(true);
  expect(samplingState.laboratoryResults).toHaveLength(1);
  expect(samplingState.laboratoryResults[0]).toMatchObject({ evaluationType: 'unset', status: 'pending' });
  expect(samplingState.sampleRecords).toHaveLength(0);

  await page.getByRole('button', { name: 'العودة للسجلات' }).click();
  await expect(page.getByRole('heading', { name: 'لوحة المتابعة' })).toBeVisible();
  let row = page.locator('.records-table tbody tr').filter({ hasText: 'جهة اختبار المرحلة' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('مورد اختبار المرحلة');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'لوحة المتابعة' })).toBeVisible();
  row = page.locator('.records-table tbody tr').filter({ hasText: 'جهة اختبار المرحلة' });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: /فتح/ }).click();
  await expect(stages.getByRole('button', { name: /المرحلة 2: التفتيش الميداني/ })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('checkbox', { name: 'تم أخذ عينات وبانتظار فحص المختبر والنتيجة' })).toBeChecked();
  await stages.getByRole('button', { name: 'المرحلة 1: التسجيل — مكتملة' }).click();
  await expect(page.getByLabel('الشركة المصنّعة / المورد')).toHaveValue('مورد اختبار المرحلة');
  await page.getByLabel('الشركة المصنّعة / المورد').fill('مورد معدّل محلياً');
  await expect(page.locator('.workflow-title-row .save-indicator')).toHaveText('محفوظ محلياً');

  await page.getByRole('button', { name: 'العودة للسجلات' }).click();
  row = page.locator('.records-table tbody tr').filter({ hasText: 'جهة اختبار المرحلة' });
  await expect(row).toContainText('مورد معدّل محلياً');
  const localReference = await row.locator('.mono').first().innerText();
  const dialogPromise = page.waitForEvent('dialog');
  const deleteClick = row.getByRole('button', { name: `حذف المعاملة ${localReference}` }).click();
  const confirm = await dialogPromise;
  expect(confirm.message()).toContain(localReference);
  await confirm.accept();
  await deleteClick;
  await expect(page.getByText('لا توجد معاملات مسجلة حتى الآن')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('CSV import previews valid and invalid rows, then atomically saves only a draft of the valid row', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'استيراد CSV' }).first().click();

  const dialog = page.getByRole('dialog', { name: /استيراد معاملة من CSV/ });
  const csv = [
    'entity_name,supplier_name,invoice_no,item_name,batch_no,qty_paid,qty_bonus,uom',
    'جهة استيراد اختبار,مورد استيراد اختبار,INV-IMPORT-001,صنف مستورد,LOT-IMPORT-001,5,1,علبة',
    'جهة استيراد اختبار,مورد استيراد اختبار,INV-IMPORT-002,صنف ناقص التشغيلة,,2,0,علبة',
  ].join('\r\n');
  await dialog.getByLabel('ملف CSV').setInputFiles({
    name: 'phase8-import-fixture.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });

  await expect(dialog.getByText('صالحة للاستيراد')).toBeVisible();
  await expect(dialog.getByText('صفوف بها ملاحظات')).toBeVisible();
  await expect(dialog.locator('.validation-panel')).toContainText('الصف 3');
  const importButton = dialog.getByRole('button', { name: /استيراد الصفوف الصالحة/ });
  await expect(importButton).toBeEnabled();
  await importButton.click();

  await expect(page.getByRole('heading', { name: 'تفاصيل المعاملة' })).toBeVisible();
  await expect(page.getByLabel('اسم الشركة المستوردة')).toHaveValue('جهة استيراد اختبار');
  await expect(page.locator('.records-table tbody tr').filter({ hasText: 'صنف مستورد' })).toHaveCount(1);
  const stages = page.getByRole('navigation', { name: 'مراحل المعاملة' });
  await expect(stages.getByRole('button', { name: /المرحلة 1: التسجيل/ })).toHaveAttribute('aria-current', 'step');
  await expect(stages.getByRole('button', { name: /المرحلة 2: التفتيش الميداني/ })).toBeDisabled();

  const persisted = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('MedInspectionLocalDB');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const names = ['shipments', 'shipmentItems', 'fieldInspections', 'warehouseInspections', 'itemInspections', 'laboratoryResults', 'importHistory', 'auditLogs'];
    const tables = {};
    for (const name of names) {
      tables[name] = await new Promise((resolve, reject) => {
        const transaction = database.transaction(name, 'readonly');
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    database.close();
    return tables;
  });
  expect(persisted.shipments).toHaveLength(1);
  expect(persisted.shipments[0].workflowStatus).toBe('draft');
  expect(persisted.shipmentItems).toHaveLength(1);
  expect(persisted.shipmentItems[0]).toMatchObject({ itemName: 'صنف مستورد', batchNo: 'LOT-IMPORT-001', qtyPaid: 5, qtyBonus: 1, totalQty: 6 });
  expect(persisted.fieldInspections).toHaveLength(1);
  expect(persisted.warehouseInspections).toHaveLength(1);
  expect(persisted.itemInspections[0].status).toBe('pending');
  expect(persisted.laboratoryResults[0]).toMatchObject({ evaluationType: 'unset', status: 'pending' });
  expect(persisted.importHistory[0]).toMatchObject({ filename: 'phase8-import-fixture.csv', totalRows: 2, validRows: 1, invalidRows: 1, importedRows: 1, status: 'completed_with_skips' });
  expect(persisted.auditLogs.some((entry) => entry.action === 'csv_import')).toBe(true);

  await page.getByRole('button', { name: 'العودة للسجلات' }).click();
  await expect(page.locator('.records-table tbody tr').filter({ hasText: 'جهة استيراد اختبار' })).toHaveCount(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.records-table tbody tr').filter({ hasText: 'جهة استيراد اختبار' })).toHaveCount(1);
  expect(pageErrors).toEqual([]);
});
