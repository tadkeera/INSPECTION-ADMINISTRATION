import type { ReportDisplayRow, ReportMetricRow } from './reportCatalog';
import { WesternNumber } from '../../components/ui';
import { formatDateTime } from '../../utils/format';
import { formatReportDetailValue, reportDetailDirection } from './reportPresentation';
import type { ReportSourceRef } from './reportTypes';
import { getReportFilterMetadata, type ReportExportEntry } from './reportExports';

interface ReportPrintViewProps {
  entries: readonly ReportExportEntry[];
  capturedAt: string;
  generatedAt: string;
  scope: 'current' | 'all';
}

function formatDate(value: string): string {
  return formatDateTime(value, value);
}

function rowSourceRefs(row: ReportDisplayRow): readonly ReportSourceRef[] {
  if (row.sourceRefs?.length) return row.sourceRefs;
  return row.sourceRef ? [row.sourceRef] : [];
}

function SourceReferences({ refs }: { refs: readonly ReportSourceRef[] }) {
  if (!refs.length) return <span className="report-print-no-ref">لا يوجد مرجع مصدر في هذا الصف</span>;
  return (
    <ul className="report-print-source-refs">
      {refs.map((ref, index) => <li key={`${ref.table}:${ref.key}:${index}`}><code dir="ltr">{ref.table} / {ref.key}</code></li>)}
    </ul>
  );
}

function MetricTable({ sectionTitle, metrics }: { sectionTitle: string; metrics: readonly ReportMetricRow[] }) {
  return (
    <div className="report-print-table-wrap">
      <table className="report-print-table">
        <caption>مؤشرات: {sectionTitle}</caption>
        <thead><tr><th scope="col">المؤشر</th><th scope="col">القيمة</th><th scope="col">الوحدة</th><th scope="col">المقام</th><th scope="col">مصادر</th><th scope="col">مراجع المصدر</th><th scope="col">التفسير</th></tr></thead>
        <tbody>
          {metrics.map((metric) => (
            <tr key={metric.id}>
              <th scope="row">{metric.label}</th>
              <td><WesternNumber value={metric.value} options={{ maximumFractionDigits: 3 }} /></td>
              <td>{metric.unit}</td>
              <td>{metric.denominator === undefined ? '—' : <WesternNumber value={metric.denominator} options={{ maximumFractionDigits: 3 }} />}</td>
              <td><WesternNumber value={metric.sourceRefs.length} /></td>
              <td><SourceReferences refs={metric.sourceRefs} /></td>
              <td>{metric.explanation || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DisplayRowTable({ sectionTitle, rows }: { sectionTitle: string; rows: readonly ReportDisplayRow[] }) {
  return (
    <div className="report-print-table-wrap">
      <table className="report-print-table">
        <caption>السجلات: {sectionTitle}</caption>
        <thead><tr><th scope="col">السجل</th><th scope="col">الملخص</th><th scope="col">الحقول المسجلة</th><th scope="col">مراجع المصدر</th></tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.sourceRef?.table ?? row.tableName ?? 'record'}:${row.sourceRef?.key ?? index}:${index}`}>
              <th scope="row"><bdi dir="auto">{row.title}</bdi></th>
              <td><bdi dir="auto">{row.subtitle}</bdi></td>
              <td>
                {row.details.length ? <dl className="report-print-details">{row.details.map((detail, detailIndex) => (
                  <div key={`${detail.label}:${detailIndex}`}><dt>{detail.label}</dt><dd><bdi dir={reportDetailDirection(detail.label)}>{formatReportDetailValue(detail)}</bdi></dd></div>
                ))}</dl> : '—'}
              </td>
              <td><SourceReferences refs={rowSourceRefs(row)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PrintModule({ entry }: { entry: ReportExportEntry }) {
  const { model, filters } = entry;
  const filterMetadata = getReportFilterMetadata(model.id, filters);
  return (
    <article className="report-print-module">
      <header className="report-print-module-heading">
        <p className="report-print-eyebrow">وحدة التقرير</p>
        <h2>{model.title}</h2>
        <p>{model.description}</p>
        <p className="report-print-filter-meta"><strong>نطاق/مرشحات الوحدة:</strong> {filterMetadata.summary}</p>
      </header>
      {model.sections.map((section) => {
        const metrics = section.metrics ?? [];
        const rows = section.rows ?? [];
        return (
          <section className="report-print-section" key={section.id}>
            <h3>{section.title}</h3>
            {section.description && <p className="report-print-section-description">{section.description}</p>}
            {metrics.length > 0 && <MetricTable sectionTitle={section.title} metrics={metrics} />}
            {rows.length > 0 && <DisplayRowTable sectionTitle={section.title} rows={rows} />}
            {!metrics.length && !rows.length && section.emptyMessage && <p className="report-print-empty">{section.emptyMessage}</p>}
          </section>
        );
      })}
    </article>
  );
}

export default function ReportPrintView({ entries, capturedAt, generatedAt, scope }: ReportPrintViewProps) {
  const title = scope === 'all' ? 'التقرير الشامل — وحدات التقارير الثلاث عشرة' : `تقرير الوحدة — ${entries[0]?.model.title ?? 'غير محددة'}`;
  return (
    <section className="report-print-view" dir="rtl" lang="ar" aria-label="نسخة الطباعة">
      <header className="report-print-cover">
        <p className="report-print-eyebrow">منظومة الرقابة والتفتيش الدوائي · تقرير محلي</p>
        <h1>{title}</h1>
        <p>وقت إنشاء التقرير: {formatDate(generatedAt)} · وقت التقاط بيانات IndexedDB: {formatDate(capturedAt)}</p>
        {scope === 'all' && <p className="report-print-scope-note">كل وحدة تستخدم ملف مرشحاتها الافتراضي؛ لا يوجد مرشح موحّد بين الوحدات.</p>}
      </header>
      {entries.map((entry) => <PrintModule key={entry.model.id} entry={entry} />)}
      <footer className="report-print-footer">
        تقرير تحليلي محلي للقراءة فقط. لا يُعد نسخة احتياطية، ولا يتضمن محتوى Blob أو قيم إعدادات التطبيق، وسجلات الإفراج/التصاريح فيه محلية غير رسمية.
      </footer>
    </section>
  );
}
