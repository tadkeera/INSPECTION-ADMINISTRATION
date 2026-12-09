import { test, expect } from '@playwright/test';

const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const appURL = `http://127.0.0.1:4174${basePath}`;

test('desktop shell activates department management, filters disabled creation options, and keeps local tools reachable', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'لوحة المتابعة' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'التقارير والتحليلات' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'سجل النشاط والتدقيق' })).toBeEnabled();
  await expect(page.getByRole('button', { name: /إدارة الأقسام/ })).toBeEnabled();
  const sidebar = page.getByRole('complementary', { name: 'القائمة الرئيسية' });
  await sidebar.getByRole('button', { name: 'طي القائمة الجانبية' }).click();
  await expect(sidebar.getByRole('button', { name: 'توسيع القائمة الجانبية' })).toBeVisible();
  await sidebar.getByRole('button', { name: 'توسيع القائمة الجانبية' }).click();

  await sidebar.getByRole('button', { name: 'إدارة الأقسام' }).click();
  await expect(page.locator('.department-management-page').getByRole('heading', { name: 'إدارة الأقسام' })).toBeVisible();
  const medicinesCard = page.locator('.department-admin-card').filter({ hasText: 'medicines' });
  await expect(medicinesCard).toBeVisible();
  await medicinesCard.getByRole('button', { name: /تعطيل/ }).click();
  const disableDialog = page.getByRole('dialog', { name: /تعطيل/ });
  await expect(disableDialog).toContainText('لن تُحذف البيانات');
  await disableDialog.getByRole('button', { name: /تأكيد التعطيل/ }).click();
  await expect(medicinesCard.getByText('غير مفعّل')).toBeVisible();

  await sidebar.getByRole('button', { name: 'جميع المعاملات' }).click();
  await expect(page.getByRole('heading', { name: 'جميع المعاملات' })).toBeVisible();
  await sidebar.getByRole('button', { name: 'معاملة جديدة' }).click();
  const newShipmentDialog = page.getByRole('dialog', { name: 'إنشاء مسودة محلية جديدة' });
  await expect(newShipmentDialog).toBeVisible();
  await expect(newShipmentDialog.locator('.new-department-card')).toHaveCount(3);
  await expect(newShipmentDialog.getByRole('button', { name: /قسم الأدوية البشرية/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'إنشاء مسودة محلية جديدة' })).toHaveCount(0);

  await sidebar.getByRole('button', { name: 'إدارة الأقسام' }).click();
  const reactivatedMedicinesCard = page.locator('.department-admin-card').filter({ hasText: 'medicines' });
  await reactivatedMedicinesCard.getByRole('button', { name: /إعادة التفعيل/ }).click();
  await expect(reactivatedMedicinesCard.getByText('مفعّل')).toBeVisible();

  await page.getByRole('button', { name: 'الاستيراد والتصدير' }).click();
  const dataTools = page.getByRole('dialog', { name: 'الاستيراد والتصدير' });
  await expect(dataTools).toBeVisible();
  await expect(dataTools.getByRole('button', { name: 'استيراد ملف CSV' })).toBeVisible();
  await expect(dataTools.getByRole('button', { name: 'تصدير كل المعاملات إلى CSV' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'النسخ الاحتياطي والاستعادة' }).click();
  await expect(page.getByRole('dialog', { name: 'النسخ الاحتياطي والاستعادة' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تنزيل نسخة احتياطية كاملة' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('mobile shell opens and closes the RTL drawer and keeps privacy action reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });

  const openMenu = page.getByRole('button', { name: 'فتح قائمة التنقل' });
  await expect(openMenu).toBeVisible();
  await openMenu.click();
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'إغلاق قائمة التنقل' }).last()).toBeVisible();

  await page.getByRole('button', { name: 'الخصوصية والتخزين المحلي' }).click();
  await expect(page.getByRole('dialog', { name: /حدود التخزين والأمان/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'فتح قائمة التنقل' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'فتح قائمة التنقل' })).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /حدود التخزين والأمان/ })).toHaveCount(0);
});
