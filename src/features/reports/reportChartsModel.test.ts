import { describe, expect, it } from 'vitest';
import type { ReportModuleId, ReportMetricRow, ReportModuleModel } from './reportCatalog';
import type { ReportSourceRef } from './reportTypes';
import { buildReportChartSpecs } from './reportChartsModel';

const shipmentRef: ReportSourceRef = { table: 'shipments', key: 'shipment-1', shipmentId: 'shipment-1' };
const itemRef: ReportSourceRef = { table: 'shipmentItems', key: 'item-1', shipmentId: 'shipment-1', itemId: 'item-1' };

function metric(id: string, label: string, value: number, unit: string, sourceRefs: readonly ReportSourceRef[]): ReportMetricRow {
  return { id, label, value, unit, sourceRefs };
}

function moduleModel(id: ReportModuleId, sections: ReportModuleModel['sections']): ReportModuleModel {
  return { id, title: 'اختبار', description: 'بيانات اختبار محلية', sections };
}

describe('report chart specifications', () => {
  it('uses the same traceable metric rows and excludes invalid or source-free values', () => {
    const valid = metric('shipments.department.medicines', 'الأدوية', 2, 'معاملة', [shipmentRef]);
    const model = moduleModel('executive', [{
      id: 'executive-distribution', title: 'الأقسام', metrics: [
        valid,
        metric('empty', 'بلا مصدر', 0, 'سجل', []),
        metric('invalid', 'قيمة غير صالحة', Number.NaN, 'سجل', [shipmentRef]),
        metric('negative', 'قيمة سالبة', -1, 'سجل', [shipmentRef]),
      ],
    }]);

    const charts = buildReportChartSpecs(model);
    expect(charts).toHaveLength(1);
    expect(charts[0].metrics).toEqual([valid]);
    expect(charts[0].metrics[0].sourceRefs).toBe(valid.sourceRefs);
  });

  it('limits the monthly chart to the latest twelve actual month buckets', () => {
    const months = Array.from({ length: 14 }, (_, index) => {
      const date = new Date(Date.UTC(2024, index, 1));
      const label = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      return metric(`shipments.submissionMonth.${label}`, label, index + 1, 'معاملة مسجلة', [
        { table: 'shipments', key: `shipment-${index}`, shipmentId: `shipment-${index}` },
      ]);
    });
    const model = moduleModel('executive', [{ id: 'executive-trend', title: 'الشهور', metrics: months }]);

    const chart = buildReportChartSpecs(model).find((spec) => spec.id === 'executive-monthly-trend');
    expect(chart?.metrics).toHaveLength(12);
    expect(chart?.metrics[0].label).toBe('2024-03');
    expect(chart?.metrics.at(-1)?.label).toBe('2025-02');
    expect(chart?.metrics.at(-1)?.sourceRefs).toBe(months.at(-1)?.sourceRefs);
    expect(chart?.description).toContain('آخر 12 شهراً');
  });

  it('plots registration counts by department without comparing different quantity units', () => {
    const departmentCount = metric('shipments.department.medicines', 'الأدوية', 2, 'معاملة', [shipmentRef]);
    const quantityInBoxes = metric('shipmentItems.totalQuantity.box', 'الكمية بوحدة box', 500, 'box', [itemRef]);
    const model = moduleModel('registration', [
      { id: 'registration-distribution', title: 'توزيع المعاملات', metrics: [departmentCount] },
      { id: 'registration-counts', title: 'الكميات', metrics: [quantityInBoxes] },
    ]);

    const charts = buildReportChartSpecs(model);
    expect(charts.map((spec) => spec.id)).toEqual(['registration-departments']);
    expect(charts[0].metrics).toEqual([departmentCount]);
    expect(charts[0].metrics[0].unit).toBe('معاملة');
  });

  it('selects status and context charts from the expected sections across workflow and governance modules', () => {
    const fieldRef: ReportSourceRef = { table: 'containerInspections', key: 'check-1', shipmentId: 'shipment-1', containerId: 'container-1' };
    const itemInspectionRef: ReportSourceRef = { table: 'itemInspections', key: 'item-check-1', shipmentId: 'shipment-1', itemId: 'item-1' };
    const warehouseRef: ReportSourceRef = { table: 'warehouseInspections', key: 'shipment-1', shipmentId: 'shipment-1' };
    const resultRef: ReportSourceRef = { table: 'laboratoryResults', key: 'result-1', shipmentId: 'shipment-1', itemId: 'item-1' };
    const auditRef: ReportSourceRef = { table: 'auditLogs', key: 'audit-1', shipmentId: 'shipment-1', entityType: 'shipment', entityId: 'shipment-1' };
    const importRef: ReportSourceRef = { table: 'importHistory', key: 'import-1' };
    const cases: Array<{ model: ReportModuleModel; expectedIds: string[] }> = [
      {
        model: moduleModel('field-inspection', [{ id: 'field-counts', title: 'الفحوص', metrics: [
          metric('containerInspections.sealStatus.intact', 'سليم', 1, 'فحص حاوية', [fieldRef]),
          metric('containerInspections.temperatureStatus.compliant', 'مطابقة مسجلة', 1, 'فحص حاوية', [fieldRef]),
          metric('itemInspections.status.conforming', 'مطابق', 1, 'فحص صنف', [itemInspectionRef]),
        ] }]),
        expectedIds: ['field-seal-status', 'field-temperature-status', 'field-item-results'],
      },
      {
        model: moduleModel('warehouse', [{ id: 'warehouse-counts', title: 'المستودعات', metrics: [
          metric('warehouseInspections.context.factory_quarantine_warehouse', 'حجر مصنع', 1, 'معاينة', [warehouseRef]),
        ] }]),
        expectedIds: ['warehouse-contexts'],
      },
      {
        model: moduleModel('laboratory', [{ id: 'laboratory-counts', title: 'النتائج', metrics: [
          metric('laboratoryResults.status.conforming', 'مطابق', 1, 'نتيجة', [resultRef]),
          metric('laboratoryResults.evaluationType.technical', 'فني', 1, 'نتيجة', [resultRef]),
        ] }]),
        expectedIds: ['laboratory-result-status', 'laboratory-evaluation-type'],
      },
      {
        model: moduleModel('department-medicines', [{ id: 'medicines-lab', title: 'نتائج القسم', metrics: [
          metric('laboratoryResults.status.conforming', 'مطابق', 1, 'نتيجة', [resultRef]),
        ] }]),
        expectedIds: ['department-medicines-lab-status'],
      },
      {
        model: moduleModel('department-medical-supplies', [{ id: 'medical_supplies-lab', title: 'نتائج القسم', metrics: [
          metric('laboratoryResults.status.conforming', 'مطابق', 1, 'نتيجة', [resultRef]),
        ] }]),
        expectedIds: ['department-medical-supplies-lab-status'],
      },
      {
        model: moduleModel('department-raw-materials', [{ id: 'raw_materials-lab', title: 'نتائج القسم', metrics: [
          metric('laboratoryResults.status.conforming', 'مطابق', 1, 'نتيجة', [resultRef]),
        ] }]),
        expectedIds: ['department-raw-materials-lab-status'],
      },
      {
        model: moduleModel('department-organizations', [{ id: 'organizations-lab', title: 'نتائج القسم', metrics: [
          metric('laboratoryResults.status.conforming', 'مطابق', 1, 'نتيجة', [resultRef]),
        ] }]),
        expectedIds: ['department-organizations-lab-status'],
      },
      {
        model: moduleModel('audit', [{ id: 'audit-counts', title: 'التدقيق', metrics: [
          metric('auditLogs.action.record_update', 'تحديث سجل', 1, 'حدث', [auditRef]),
        ] }]),
        expectedIds: ['audit-actions'],
      },
      {
        model: moduleModel('imports', [{ id: 'import-counts', title: 'الاستيراد', metrics: [
          metric('importHistory.status.completed', 'مكتمل', 1, 'عملية', [importRef]),
        ] }]),
        expectedIds: ['imports-status'],
      },
    ];

    for (const { model, expectedIds } of cases) {
      const charts = buildReportChartSpecs(model);
      expect(charts.map((spec) => spec.id)).toEqual(expectedIds);
      expect(charts.flatMap((spec) => spec.metrics).every((row) => row.sourceRefs.length > 0)).toBe(true);
    }
  });

  it('does not render zero categories without source records or charts for integrity-only data', () => {
    const model = moduleModel('release', [{
      id: 'release-counts', title: 'الأهلية', metrics: [
        metric('release.eligible', 'مستوفية', 0, 'معاملة', []),
        metric('release.blocked', 'محجوبة', 1, 'معاملة', [shipmentRef]),
      ],
    }]);
    const chart = buildReportChartSpecs(model)[0];
    expect(chart.metrics.map((row) => row.id)).toEqual(['release.blocked']);

    expect(buildReportChartSpecs(moduleModel('data-integrity', [{
      id: 'integrity-tables', title: 'الجداول', metrics: [metric('shipments.recordCount', 'المعاملات', 1, 'سجل', [shipmentRef])],
    }]))).toEqual([]);
  });
});
