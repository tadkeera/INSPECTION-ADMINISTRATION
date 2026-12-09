import { describe, expect, it } from 'vitest';
import { DEPARTMENT_IDS } from './departments';
import {
  createDefaultDepartmentManagementSettings,
  getActiveDepartmentIds,
  getDepartmentDisplayName,
  normalizeDepartmentManagementSettings,
} from './departmentManagement';

describe('department management settings', () => {
  it('starts with exactly the four permanent departments enabled', () => {
    const settings = createDefaultDepartmentManagementSettings();
    expect(Object.keys(settings.departments)).toEqual(DEPARTMENT_IDS);
    expect(getActiveDepartmentIds(settings)).toEqual(DEPARTMENT_IDS);
  });

  it('normalizes untrusted settings without accepting or removing permanent IDs', () => {
    const settings = normalizeDepartmentManagementSettings({
      version: 99,
      departments: {
        medicines: { enabled: false, displayName: '  الأدوية المعدلة  ', shortName: ' دواء ', description: ' وصف ' },
        unknown_department: { enabled: true, displayName: 'غير معروف' },
        medical_supplies: { enabled: 'false', displayName: '', shortName: '', description: 8 },
      },
    });

    expect(Object.keys(settings.departments)).toEqual(DEPARTMENT_IDS);
    expect(settings.version).toBe(1);
    expect(settings.departments.medicines).toEqual({
      enabled: false,
      displayName: 'الأدوية المعدلة',
      shortName: 'دواء',
      description: 'وصف',
    });
    expect(settings.departments.medical_supplies.enabled).toBe(true);
    expect(settings.departments.medical_supplies.displayName).toBe('قسم المستلزمات والأجهزة الطبية');
    expect(getDepartmentDisplayName(settings, 'medicines')).toBe('الأدوية المعدلة');
    expect(getActiveDepartmentIds(settings)).not.toContain('medicines');
  });

  it('bounds edited labels and descriptions', () => {
    const settings = normalizeDepartmentManagementSettings({
      departments: { organizations: { enabled: true, displayName: 'x'.repeat(120), shortName: 'y'.repeat(50), description: 'z'.repeat(600) } },
    });
    expect(settings.departments.organizations.displayName).toHaveLength(80);
    expect(settings.departments.organizations.shortName).toHaveLength(40);
    expect(settings.departments.organizations.description).toHaveLength(500);
  });
});
