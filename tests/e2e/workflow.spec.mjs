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
