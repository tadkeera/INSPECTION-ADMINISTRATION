import type { DepartmentId, WarehouseContext } from './types';

export interface DepartmentConfig {
  id: DepartmentId;
  name: string;
  shortName: string;
  entityLabel: string;
  entityPlaceholder: string;
  licenseLabel: string;
  supplierLabel: string;
  labTitle: string;
  labProcedureLabel: string;
  permitTitle: string;
  warehouseContext: WarehouseContext;
  color: string;
}

export const DEPARTMENTS: Record<DepartmentId, DepartmentConfig> = {
  medicines: {
    id: 'medicines',
    name: 'قسم الأدوية البشرية',
    shortName: 'الأدوية',
    entityLabel: 'اسم الشركة المستوردة',
    entityPlaceholder: 'اسم الجهة المستوردة',
    licenseLabel: 'رقم رخصة المزاولة الصيدلانية',
    supplierLabel: 'الشركة المصنّعة / المورد',
    labTitle: 'المختبر الوطني للرقابة الدوائية',
    labProcedureLabel: 'مرجع الإجراء الدوائي / طريقة الفحص',
    permitTitle: 'تصريح نقل دوائي داخلي',
    warehouseContext: 'licensed_importer_warehouse',
    color: 'blue',
  },
  medical_supplies: {
    id: 'medical_supplies',
    name: 'قسم المستلزمات والأجهزة الطبية',
    shortName: 'المستلزمات الطبية',
    entityLabel: 'اسم المستورد / الوكيل التجاري',
    entityPlaceholder: 'اسم الجهة المستوردة أو الوكيل',
    licenseLabel: 'رقم رخصة استيراد المستلزمات الطبية',
    supplierLabel: 'الشركة المصنّعة',
    labTitle: 'الفحص الفني والمعايرة الهندسية',
    labProcedureLabel: 'مرجع الفحص الفني / المعايرة',
    permitTitle: 'تصريح نقل / توريد للمرافق الطبية',
    warehouseContext: 'licensed_importer_warehouse',
    color: 'teal',
  },
  raw_materials: {
    id: 'raw_materials',
    name: 'قسم المواد الخام للمصانع المحلية',
    shortName: 'المواد الخام',
    entityLabel: 'اسم المصنع الدوائي المحلي المستفيد',
    entityPlaceholder: 'اسم المصنع المستفيد',
    licenseLabel: 'رقم الترخيص الصناعي للمصنع',
    supplierLabel: 'الشركة الموردة / المصنّعة للمادة الخام',
    labTitle: 'مختبر تحليل المواد الأولية',
    labProcedureLabel: 'الدستور الدوائي / مرجع التحليل',
    permitTitle: 'تصريح نقل مباشر إلى مستودع الحجر بالمصنع',
    warehouseContext: 'factory_quarantine_warehouse',
    color: 'amber',
  },
  organizations: {
    id: 'organizations',
    name: 'قسم المنظمات الطبية والإنسانية',
    shortName: 'المنظمات',
    entityLabel: 'اسم المنظمة / الجهة الإنسانية',
    entityPlaceholder: 'اسم المنظمة أو الجهة المستفيدة',
    licenseLabel: 'رقم اتفاقية المقر / اعتماد الوزارة',
    supplierLabel: 'جهة الإمداد / المورد',
    labTitle: 'فحص الشحنات والحقائب الطبية',
    labProcedureLabel: 'مرجع فحص المطابقة / التقييم الفني',
    permitTitle: 'تصريح توزيع إنساني للمرافق الصحية',
    warehouseContext: 'humanitarian_organization_warehouse',
    color: 'green',
  },
};

export const DEPARTMENT_IDS = Object.keys(DEPARTMENTS) as DepartmentId[];

export function isDepartmentId(value: unknown): value is DepartmentId {
  return typeof value === 'string' && DEPARTMENT_IDS.includes(value as DepartmentId);
}

export function warehouseContextLabel(context: WarehouseContext): string {
  switch (context) {
    case 'licensed_importer_warehouse': return 'مستودع مستورد مرخّص';
    case 'factory_quarantine_warehouse': return 'مستودع حجر بالمصنع المحلي';
    case 'humanitarian_organization_warehouse': return 'مستودع منظمة إنسانية';
  }
}
