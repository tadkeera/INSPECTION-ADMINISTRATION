import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InspectionDatabase } from '../db/database';
import { importAggregateTransaction, makeEmptyImportHistory, saveAggregate } from '../db/repository';
import { createEmptyAggregate } from '../domain/createAggregate';
import {
  createDefaultDepartmentManagementSettings,
  DEPARTMENT_MANAGEMENT_SETTINGS_KEY,
  type DepartmentManagementSettings,
} from '../domain/departmentManagement';
import { publishDepartmentManagementSettings } from '../domain/departmentManagementRegistry';
import {
  loadDepartmentManagementSettings,
  saveDepartmentManagementSettings,
} from './departmentManagement';

const testDatabase = new InspectionDatabase('DepartmentManagementServiceTests');

beforeEach(async () => {
  await testDatabase.delete();
  await testDatabase.open();
  publishDepartmentManagementSettings(createDefaultDepartmentManagementSettings());
});

afterEach(async () => {
  await testDatabase.delete();
  publishDepartmentManagementSettings(createDefaultDepartmentManagementSettings());
});

describe('department settings persistence and creation guard', () => {
  it('persists and reloads display settings through applicationSettings', async () => {
    const next: DepartmentManagementSettings = createDefaultDepartmentManagementSettings();
    next.departments.medicines = {
      ...next.departments.medicines,
      displayName: 'إدارة الأدوية المعدلة',
      shortName: 'أدوية خاصة',
      description: 'وصف إداري محلي.',
      enabled: true,
    };

    await saveDepartmentManagementSettings(next, testDatabase);
    publishDepartmentManagementSettings(createDefaultDepartmentManagementSettings());
    const loaded = await loadDepartmentManagementSettings(testDatabase);

    expect(loaded.departments.medicines).toEqual(next.departments.medicines);
    expect(await testDatabase.applicationSettings.get(DEPARTMENT_MANAGEMENT_SETTINGS_KEY)).toMatchObject({
      key: DEPARTMENT_MANAGEMENT_SETTINGS_KEY,
      value: loaded,
    });
  });

  it('blocks disabled departments in both manual creation and CSV import without partial writes', async () => {
    const disabled = createDefaultDepartmentManagementSettings();
    disabled.departments.medicines = { ...disabled.departments.medicines, enabled: false };
    await saveDepartmentManagementSettings(disabled, testDatabase);

    const manualDraft = createEmptyAggregate('medicines');
    await expect(saveAggregate(manualDraft, testDatabase)).rejects.toThrow('معطّل');
    expect(await testDatabase.shipments.count()).toBe(0);

    const importedDraft = createEmptyAggregate('medicines');
    const history = makeEmptyImportHistory('disabled.csv', 'medicines', 1, 1, 0, 0, 1);
    await expect(importAggregateTransaction(importedDraft, history, testDatabase)).rejects.toThrow('معطّل');
    expect(await testDatabase.shipments.count()).toBe(0);
    expect(await testDatabase.importHistory.count()).toBe(0);
    expect(await testDatabase.auditLogs.count()).toBe(0);
  });

  it('allows an existing historical transaction to remain editable after its department is disabled', async () => {
    const draft = createEmptyAggregate('medical_supplies');
    draft.shipment.entityName = 'جهة قديمة';
    await saveAggregate(draft, testDatabase);

    const disabled = createDefaultDepartmentManagementSettings();
    disabled.departments.medical_supplies = { ...disabled.departments.medical_supplies, enabled: false };
    await saveDepartmentManagementSettings(disabled, testDatabase);

    const edited = { ...draft, shipment: { ...draft.shipment, entityName: 'جهة تاريخية محفوظة' } };
    await expect(saveAggregate(edited, testDatabase)).resolves.toMatchObject({ shipment: { entityName: 'جهة تاريخية محفوظة' } });
    expect(await testDatabase.shipments.get(draft.shipment.id)).toMatchObject({
      department: 'medical_supplies',
      entityName: 'جهة تاريخية محفوظة',
    });
  });
});
