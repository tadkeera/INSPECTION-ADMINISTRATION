import type { DepartmentId } from './types';
import { DEPARTMENTS, DEPARTMENT_IDS, isDepartmentId } from './departments';

export const DEPARTMENT_MANAGEMENT_SETTINGS_KEY = 'department-management.v1';

export interface DepartmentDisplaySettings {
  enabled: boolean;
  displayName: string;
  shortName: string;
  description: string;
}

export interface DepartmentManagementSettings {
  version: 1;
  departments: Record<DepartmentId, DepartmentDisplaySettings>;
}

export const DEFAULT_DEPARTMENT_DESCRIPTIONS: Readonly<Record<DepartmentId, string>> = {
  medicines: 'متابعة معاملات الأدوية البشرية ومتطلبات تسجيلها وفحصها.',
  medical_supplies: 'إدارة المستلزمات والأجهزة الطبية ومتطلبات الفحص الفني والمعايرة.',
  raw_materials: 'متابعة المواد الخام للمصانع المحلية وسياق الحجر والفحوص المرتبطة بها.',
  organizations: 'متابعة الشحنات الطبية والإنسانية وسياق المنظمة والتوزيع المحلي.',
};

export function createDefaultDepartmentManagementSettings(): DepartmentManagementSettings {
  return {
    version: 1,
    departments: Object.fromEntries(DEPARTMENT_IDS.map((id) => [id, {
      enabled: true,
      displayName: DEPARTMENTS[id].name,
      shortName: DEPARTMENTS[id].shortName,
      description: DEFAULT_DEPARTMENT_DESCRIPTIONS[id],
    }])) as Record<DepartmentId, DepartmentDisplaySettings>,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, fallback: string, maxLength: number, allowEmpty = false): string {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  if (!text && !allowEmpty) return fallback;
  return text.slice(0, maxLength);
}

/** Validate persisted/backup values while preserving only the four permanent department IDs. */
export function normalizeDepartmentManagementSettings(value: unknown): DepartmentManagementSettings {
  const defaults = createDefaultDepartmentManagementSettings();
  const root = isObject(value) ? value : {};
  const source = isObject(root.departments) ? root.departments : {};
  const departments = {} as Record<DepartmentId, DepartmentDisplaySettings>;

  for (const id of DEPARTMENT_IDS) {
    const raw = isObject(source[id]) ? source[id] as Record<string, unknown> : {};
    departments[id] = {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      displayName: boundedText(raw.displayName, defaults.departments[id].displayName, 80),
      shortName: boundedText(raw.shortName, defaults.departments[id].shortName, 40),
      description: boundedText(raw.description, defaults.departments[id].description, 500, true),
    };
  }

  return { version: 1, departments };
}

export function getActiveDepartmentIds(settings: DepartmentManagementSettings): DepartmentId[] {
  return DEPARTMENT_IDS.filter((id) => settings.departments[id].enabled);
}

export function isDepartmentEnabled(settings: DepartmentManagementSettings, id: DepartmentId): boolean {
  return settings.departments[id].enabled;
}

export function getDepartmentDisplayName(settings: DepartmentManagementSettings, id: DepartmentId): string {
  return settings.departments[id].displayName;
}

export function getDepartmentShortName(settings: DepartmentManagementSettings, id: DepartmentId): string {
  return settings.departments[id].shortName;
}

export function isKnownDepartmentId(value: unknown): value is DepartmentId {
  return isDepartmentId(value);
}
