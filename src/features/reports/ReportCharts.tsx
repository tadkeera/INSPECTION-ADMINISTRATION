import { BarChart3, Database, ListFilter } from 'lucide-react';
import { Button, WesternNumber } from '../../components/ui';
import { formatNumber } from '../../utils/format';
import type { ReportChartSpec } from './reportChartsModel';
import { buildReportChartSpecs } from './reportChartsModel';
import type { ReportModuleModel, ReportMetricRow } from './reportCatalog';
import type { ReportSourceRef } from './reportTypes';

interface ReportChartsProps {
  model: ReportModuleModel;
  onTrace: (refs: readonly ReportSourceRef[], title: string) => void;
}

function formatValue(value: number): string {
  return formatNumber(value, { maximumFractionDigits: 3 });
}

function ChartCard({ spec, onTrace }: { spec: ReportChartSpec; onTrace: ReportChartsProps['onTrace'] }) {
  const maximum = Math.max(1, ...spec.metrics.map((metric) => metric.value));
  return (
    <section className="report-chart-card" aria-labelledby={`chart-${spec.id}`}>
      <header className="report-chart-header">
        <div><h3 id={`chart-${spec.id}`}>{spec.title}</h3><p id={`chart-description-${spec.id}`}>{spec.description}</p></div>
        <span className="report-chart-type"><BarChart3 size={14} /> أعمدة أفقية</span>
      </header>
      <div className="report-chart-plot" role="group" aria-labelledby={`chart-${spec.id}`} aria-describedby={`chart-description-${spec.id}`}>
        {spec.metrics.map((metric) => {
          const width = Math.max(0, Math.min(100, (metric.value / maximum) * 100));
          return (
            <button
              className="report-chart-bar-row"
              key={metric.id}
              type="button"
              onClick={() => onTrace(metric.sourceRefs, `${spec.title} — ${metric.label}`)}
              aria-label={`عرض سجلات ${metric.label} في ${spec.title}: ${formatValue(metric.value)} ${metric.unit}، ${formatNumber(metric.sourceRefs.length)} سجل مصدر`}
            >
              <span className="report-chart-label" title={metric.label}>{metric.label}</span>
              <span className="report-chart-track" aria-hidden="true"><span className="report-chart-fill" style={{ width: `${width}%` }} /></span>
              <span className="report-chart-value"><WesternNumber value={metric.value} options={{ maximumFractionDigits: 3 }} /> <small>{metric.unit}</small></span>
            </button>
          );
        })}
      </div>
      <details className="report-chart-table-details">
        <summary><ListFilter size={14} /> جدول القيم والمراجع</summary>
        <div className="table-scroll">
          <table className="report-chart-table">
            <caption>{spec.title} — القيم نفسها المعروضة في المخطط</caption>
            <thead><tr><th scope="col">الفئة</th><th scope="col">القيمة</th><th scope="col">الوحدة</th><th scope="col">سجلات المصدر</th><th scope="col">التتبّع</th></tr></thead>
            <tbody>
              {spec.metrics.map((metric) => <ChartDataRow key={metric.id} metric={metric} title={spec.title} onTrace={onTrace} />)}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function ChartDataRow({ metric, title, onTrace }: { metric: ReportMetricRow; title: string; onTrace: ReportChartsProps['onTrace'] }) {
  return (
    <tr>
      <th scope="row">{metric.label}</th>
      <td><WesternNumber value={metric.value} options={{ maximumFractionDigits: 3 }} /></td>
      <td>{metric.unit}</td>
      <td><WesternNumber value={metric.sourceRefs.length} /></td>
      <td><Button size="sm" variant="quiet" onClick={() => onTrace(metric.sourceRefs, `${title} — ${metric.label}`)}><Database size={13} /> المصادر</Button></td>
    </tr>
  );
}

export default function ReportCharts({ model, onTrace }: ReportChartsProps) {
  const specs = buildReportChartSpecs(model);
  if (!specs.length) return null;
  return (
    <section className="report-charts-section" aria-labelledby="report-charts-title">
      <header className="report-charts-heading"><div><span><BarChart3 size={16} /> التوزيعات المشتقة من المرشحات الحالية</span><h2 id="report-charts-title">الرسوم التفاعلية</h2><p>اضغط أي فئة لفتح سجلاتها الفعلية؛ الجدول البديل يعرض القيم والوحدات نفسها.</p></div></header>
      <div className="report-chart-grid">{specs.map((spec) => <ChartCard key={spec.id} spec={spec} onTrace={onTrace} />)}</div>
    </section>
  );
}
