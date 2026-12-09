import type { ReportModuleModel, ReportMetricRow } from './reportCatalog';

export interface ReportChartSpec {
  id: string;
  title: string;
  description: string;
  metrics: readonly ReportMetricRow[];
}

function sectionMetrics(model: ReportModuleModel, sectionId: string): readonly ReportMetricRow[] {
  return model.sections.find((section) => section.id === sectionId)?.metrics ?? [];
}

function metricPrefix(model: ReportModuleModel, sectionId: string, prefix: string): ReportMetricRow[] {
  return sectionMetrics(model, sectionId).filter((metric) => metric.id.startsWith(prefix));
}

function meaningful(metrics: readonly ReportMetricRow[]): ReportMetricRow[] {
  return metrics.filter((metric) => Number.isFinite(metric.value) && metric.value >= 0 && metric.sourceRefs.length > 0);
}

function chart(id: string, title: string, description: string, metrics: readonly ReportMetricRow[]): ReportChartSpec | null {
  const rows = meaningful(metrics);
  return rows.length ? { id, title, description, metrics: rows } : null;
}

function withCharts(...specs: Array<ReportChartSpec | null>): ReportChartSpec[] {
  return specs.filter((spec): spec is ReportChartSpec => spec !== null);
}

const DEPARTMENT_LAB_SECTION_IDS = {
  'department-medicines': 'medicines-lab',
  'department-medical-supplies': 'medical_supplies-lab',
  'department-raw-materials': 'raw_materials-lab',
  'department-organizations': 'organizations-lab',
} as const;

export function buildReportChartSpecs(model: ReportModuleModel): ReportChartSpec[] {
  switch (model.id) {
    case 'executive': {
      const trend = sectionMetrics(model, 'executive-trend');
      const displayedTrend = trend.slice(-12);
      return withCharts(
        chart('executive-departments', 'المعاملات حسب القسم', 'عدد سجلات shipments لكل قسم في المرشحات الحالية؛ كل عمود معاملة.', sectionMetrics(model, 'executive-distribution')),
        chart('executive-workflow-status', 'حالات سير العمل المسجلة', 'عدد المعاملات بكل حالة محفوظة؛ الفئات مصدرها سجلات المعاملات المطابقة.', sectionMetrics(model, 'executive-status')),
        chart('executive-monthly-trend', 'المعاملات بحسب شهر التسجيل', trend.length > 12
          ? 'آخر 12 شهراً مسجلاً حسب submissionDate؛ الجدول يعرض الفئات الظاهرة في الرسم، والبطاقات تعرض كل الأشهر.'
          : 'التجميع بحسب الشهر الصالح من shipments.submissionDate فقط؛ لا يُخترع شهر للتاريخ المفقود.', displayedTrend),
      );
    }
    case 'registration':
      return withCharts(chart(
        'registration-departments', 'المعاملات بحسب القسم',
        'عدد سجلات shipments لكل قسم في مرشحات التسجيل الحالية؛ كل عمود معاملة، ولا تُخلط أعداد الأصناف أو الحاويات معها.',
        sectionMetrics(model, 'registration-distribution'),
      ));
    case 'field-inspection':
      return withCharts(
        chart('field-seal-status', 'حالة أختام الحاويات', 'عدد فحوص الحاويات حسب sealStatus المسجل.', metricPrefix(model, 'field-counts', 'containerInspections.sealStatus.')),
        chart('field-temperature-status', 'حالة مطابقة الحرارة المسجلة', 'عدد فحوص الحاويات حسب temperatureStatus المدخل؛ لا يستنتج الرسم قراراً جديداً.', metricPrefix(model, 'field-counts', 'containerInspections.temperatureStatus.')),
        chart('field-item-results', 'نتائج فحص الأصناف', 'عدد سجلات itemInspections حسب الحالة المدخلة.', metricPrefix(model, 'field-counts', 'itemInspections.status.')),
      );
    case 'warehouse':
      return withCharts(chart(
        'warehouse-contexts', 'معاينات المستودعات بحسب السياق',
        'عدد سجلات warehouseInspections في كل سياق مسجل؛ لا تختلط متطلبات الحجر وخطة التوزيع.',
        metricPrefix(model, 'warehouse-counts', 'warehouseInspections.context.'),
      ));
    case 'laboratory':
      return withCharts(
        chart('laboratory-result-status', 'النتائج بحسب الحالة المسجلة', 'عدد سجلات النتائج المخبرية/الفنية حسب الحالة التي حُفظت.', metricPrefix(model, 'laboratory-counts', 'laboratoryResults.status.')),
        chart('laboratory-evaluation-type', 'النتائج بحسب نوع التقييم', 'عدد سجلات النتائج حسب evaluationType؛ لا تُعامل التقييمات الفنية كعينات مختبرية.', metricPrefix(model, 'laboratory-counts', 'laboratoryResults.evaluationType.')),
      );
    case 'release': {
      const eligibility = meaningful(sectionMetrics(model, 'release-counts').filter((metric) => metric.id === 'release.eligible' || metric.id === 'release.blocked'));
      if (!eligibility.length) return [];
      return [{
        id: 'release-eligibility', title: 'الأهلية وفق القواعد المحلية الحالية',
        description: 'معاملات مستوفية/محجوبة بحسب قواعد المجال الحالية؛ الفئات الصفرية بلا سجلات لا تُرسم. هذا ليس قرار اعتماد تنظيمي ولا ينشئ سجل إفراج.',
        metrics: eligibility,
      }];
    }
    case 'department-medicines':
    case 'department-medical-supplies':
    case 'department-raw-materials':
    case 'department-organizations': {
      const suffix = model.id.replace('department-', '');
      return withCharts(chart(
        `department-${suffix}-lab-status`, 'نتائج المختبر/التقييم الفني حسب الحالة',
        'عدد النتائج المرتبطة بمعاملات هذا القسم حسب الحالة المحفوظة.',
        sectionMetrics(model, DEPARTMENT_LAB_SECTION_IDS[model.id]),
      ));
    }
    case 'audit':
      return withCharts(chart(
        'audit-actions', 'أحداث التدقيق حسب الإجراء',
        'عدد سجلات auditLogs بحسب action كما حُفظت؛ لا تُضاف هوية مستخدم.',
        metricPrefix(model, 'audit-counts', 'auditLogs.action.'),
      ));
    case 'imports':
      return withCharts(chart(
        'imports-status', 'عمليات الاستيراد حسب الحالة',
        'عدد سجلات importHistory حسب الحالة المسجلة؛ لا يعاد تنفيذ أي عملية.',
        metricPrefix(model, 'import-counts', 'importHistory.status.'),
      ));
    default:
      return [];
  }
}
