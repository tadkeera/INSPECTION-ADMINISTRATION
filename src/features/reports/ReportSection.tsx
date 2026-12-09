import { ArrowUpLeft, Database, ExternalLink } from 'lucide-react';
import { EmptyState, SectionCard, WesternNumber } from '../../components/ui';
import { formatNumber } from '../../utils/format';
import { formatReportDetailValue, reportDetailDirection } from './reportPresentation';
import type { ReportTableName, ReportSourceRef } from './reportTypes';
import type { ReportSectionModel } from './reportCatalog';

interface ReportSectionProps {
  section: ReportSectionModel;
  onTrace: (refs: readonly ReportSourceRef[], title: string) => void;
  onViewTable: (table: ReportTableName, title: string) => void;
}

function formatCount(value: number): string {
  return formatNumber(value, { maximumFractionDigits: 3 });
}

export default function ReportSection({ section, onTrace, onViewTable }: ReportSectionProps) {
  const hasMetrics = section.metrics !== undefined;
  const hasRows = section.rows !== undefined;
  return (
    <SectionCard id={section.id} className="report-section-card" title={section.title} description={section.description}>
      {hasMetrics && (
        section.metrics?.length ? (
          <div className="report-metric-grid">
            {section.metrics.map((metric) => (
              <button
                className={`report-metric-card ${metric.tone ? `tone-${metric.tone}` : ''}`}
                type="button"
                key={metric.id}
                onClick={() => onTrace(metric.sourceRefs, metric.label)}
                aria-label={`عرض مصادر ${metric.label}: ${formatCount(metric.value)} ${metric.unit}`}
              >
                <span className="report-metric-label">{metric.label}</span>
                <strong className="report-metric-value"><WesternNumber value={metric.value} options={{ maximumFractionDigits: 3 }} /></strong>
                <span className="report-metric-unit">{metric.unit} · <WesternNumber value={metric.sourceRefs.length} /> مصدر</span>
                {metric.explanation && <small className="report-metric-explanation">{metric.explanation}</small>}
                <span className="report-metric-link"><Database size={13} /> تتبّع المصادر</span>
              </button>
            ))}
          </div>
        ) : <EmptyState icon={<Database size={25} />} title="لا توجد قيم ضمن النتائج الحالية" description="لا تُعرض فئات فارغة كأنها بيانات محفوظة." />
      )}
      {hasRows && (
        section.rows?.length ? (
          <div className="report-record-list">
            {section.rows.map((row, index) => (
              <article className={`report-data-row ${row.tone ? `tone-${row.tone}` : ''}`} key={row.sourceRef ? `${row.sourceRef.table}:${row.sourceRef.key}:${index}` : `${row.tableName ?? 'row'}:${index}`}>
                <div className="report-data-row-main">
                  <strong><bdi dir="auto">{row.title}</bdi></strong>
                  <small><bdi dir="auto">{row.subtitle}</bdi></small>
                </div>
                <dl className="report-data-row-details">
                  {row.details.map((detail, detailIndex) => (
                    <div key={`${detail.label}-${detailIndex}`}><dt>{detail.label}</dt><dd><bdi dir={reportDetailDirection(detail.label)}>{formatReportDetailValue(detail)}</bdi></dd></div>
                  ))}
                </dl>
                <div className="report-data-row-action">
                  {(row.sourceRefs?.length ?? 0) > 0 || row.sourceRef ? (
                    <button className="report-link-button" type="button" onClick={() => onTrace(row.sourceRefs?.length ? row.sourceRefs : [row.sourceRef!], row.title)}>
                      <ExternalLink size={14} /> {(row.sourceRefs?.length ?? 1) > 1 ? `عرض ${formatNumber(row.sourceRefs?.length ?? 1)} مصدراً` : 'عرض المصدر'}
                    </button>
                  ) : null}
                  {!row.sourceRef && row.tableName ? (
                    <button className="report-link-button" type="button" onClick={() => onViewTable(row.tableName!, row.title)}>
                      <ArrowUpLeft size={14} /> عرض السجلات
                    </button>
                  ) : null}
                  {!row.sourceRef && !row.sourceRefs?.length && !row.tableName && <span className="report-source-unavailable">لا يوجد مرجع محفوظ لهذا الصف</span>}
                </div>
              </article>
            ))}
          </div>
        ) : <EmptyState icon={<Database size={25} />} title={section.emptyMessage ?? 'لا توجد سجلات مطابقة'} description="النتيجة فارغة من قاعدة البيانات المحلية الحالية." />
      )}
    </SectionCard>
  );
}
