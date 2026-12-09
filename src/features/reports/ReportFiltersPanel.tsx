import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { DEPARTMENT_IDS, warehouseContextLabel } from '../../domain/departments';
import { getDepartmentShortName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import type { WorkflowStatus } from '../../domain/types';
import { Button, Field, SelectInput, TextInput } from '../../components/ui';
import { WORKFLOW_STATUS_LABELS } from './reportAggregations';
import { formatDateValue } from '../../utils/format';
import {
  getActiveReportFilterIds, getReportDateSourceOptions, getReportFilterFields,
} from './reportFilters';
import type {
  ReportFilterFieldDefinition, ReportFilterFieldId,
  ReportFilterProfileId, ReportFilters,
} from './reportTypes';

interface ReportFiltersPanelProps {
  profileId: ReportFilterProfileId;
  draft: ReportFilters;
  applied: ReportFilters;
  hideDepartment?: boolean;
  onChange: (next: ReportFilters) => void;
  onApply: () => void;
  onReset: () => void;
  onClearSearch: () => void;
  onRemoveFilter: (field: ReportFilterFieldId) => void;
}

type SelectOption = { value: string; label: string };

const optionMap: Partial<Record<ReportFilterFieldId, readonly SelectOption[]>> = {
  workflowStatus: (Object.keys(WORKFLOW_STATUS_LABELS) as WorkflowStatus[]).map((status) => ({ value: status, label: WORKFLOW_STATUS_LABELS[status] })),
  inspectionStatus: [
    { value: 'pending', label: 'قيد الانتظار' }, { value: 'conforming', label: 'مطابق' },
    { value: 'nonconforming', label: 'غير مطابق' }, { value: 'seized', label: 'محرز' },
  ],
  sealStatus: [
    { value: 'pending', label: 'غير محسوم' }, { value: 'intact', label: 'سليم' }, { value: 'broken', label: 'غير سليم' },
  ],
  temperatureStatus: [
    { value: 'pending', label: 'غير محسومة' }, { value: 'compliant', label: 'مطابقة مسجلة' }, { value: 'noncompliant', label: 'غير مطابقة مسجلة' },
  ],
  warehouseContext: [
    { value: 'licensed_importer_warehouse', label: warehouseContextLabel('licensed_importer_warehouse') },
    { value: 'factory_quarantine_warehouse', label: warehouseContextLabel('factory_quarantine_warehouse') },
    { value: 'humanitarian_organization_warehouse', label: warehouseContextLabel('humanitarian_organization_warehouse') },
  ],
  receiptStatus: [
    { value: 'yes', label: 'نعم' }, { value: 'no', label: 'لا' }, { value: 'unknown', label: 'غير محدد' },
  ],
  storageStatus: [
    { value: 'yes', label: 'مطابق' }, { value: 'no', label: 'غير مطابق' }, { value: 'unknown', label: 'غير محدد' },
  ],
  laboratoryStatus: [
    { value: 'pending', label: 'معلق' }, { value: 'conforming', label: 'مطابق' }, { value: 'nonconforming', label: 'غير مطابق' },
  ],
  evaluationType: [
    { value: 'unset', label: 'غير محدد' }, { value: 'laboratory', label: 'مختبري' }, { value: 'technical', label: 'فني' },
  ],
  importStatus: [
    { value: 'completed', label: 'مكتمل' }, { value: 'completed_with_skips', label: 'مكتمل مع تجاوز صفوف' }, { value: 'failed', label: 'فشل' },
  ],
};

function optionsForField(id: ReportFilterFieldId, settings: ReturnType<typeof useDepartmentSettings>): readonly SelectOption[] {
  if (id === 'department') return DEPARTMENT_IDS.map((departmentId) => ({ value: departmentId, label: getDepartmentShortName(settings, departmentId) }));
  return optionMap[id] ?? [];
}

function fieldValue(filters: ReportFilters, id: ReportFilterFieldId): string {
  return String(filters[id] ?? '');
}

function fieldLabel(definition: ReportFilterFieldDefinition, profileId: ReportFilterProfileId): string {
  if (definition.id === 'department' && profileId === 'department') return 'القسم الحالي';
  if (definition.id === 'search') return 'بحث في السجلات';
  return definition.label;
}

function activeFilterLabel(id: ReportFilterFieldId, filters: ReportFilters, profileId: ReportFilterProfileId, settings: ReturnType<typeof useDepartmentSettings>): string {
  if (id === 'dateRange' && filters.dateRange) {
    const source = getReportDateSourceOptions(profileId).find((candidate) => candidate.id === filters.dateRange?.source);
    return `${source?.label ?? 'التاريخ'}: ${filters.dateRange.from ? formatDateValue(filters.dateRange.from) : 'بلا بداية'} — ${filters.dateRange.to ? formatDateValue(filters.dateRange.to) : 'بلا نهاية'}`;
  }
  const definition = getReportFilterFields(profileId).find((field) => field.id === id);
  const label = definition ? fieldLabel(definition, profileId) : id;
  const selected = optionsForField(id, settings).find((option) => option.value === fieldValue(filters, id))?.label;
  const value = selected ?? fieldValue(filters, id);
  return value ? `${label}: ${value}` : label;
}

export default function ReportFiltersPanel({
  profileId, draft, applied, hideDepartment = false, onChange, onApply, onReset, onClearSearch, onRemoveFilter,
}: ReportFiltersPanelProps) {
  const settings = useDepartmentSettings();
  const fields = getReportFilterFields(profileId).filter((field) => !(hideDepartment && field.id === 'department'));
  const dateSources = getReportDateSourceOptions(profileId);
  const selectedSource = draft.dateRange?.source ?? dateSources[0]?.id ?? '';
  const dateFrom = draft.dateRange?.from ?? '';
  const dateTo = draft.dateRange?.to ?? '';
  const active = getActiveReportFilterIds(applied);

  const update = (id: ReportFilterFieldId, value: string) => {
    if (id === 'dateRange') return;
    const next = { ...draft, [id]: value } as ReportFilters;
    onChange(next);
  };
  const updateDate = (source: string, from: string, to: string) => {
    onChange({
      ...draft,
      dateRange: from || to ? { source: source as NonNullable<ReportFilters['dateRange']>['source'], from: from || undefined, to: to || undefined } : null,
    });
  };

  return (
    <section className="report-filters-panel" aria-label="مرشحات التقرير">
      <div className="report-filter-heading"><div><SlidersHorizontal size={17} /><strong>تصفية النتائج</strong><span>كل مرشح يطبق على بيانات اللقطة الحالية</span></div><div className="report-filter-actions"><Button size="sm" onClick={onApply}>تطبيق المرشحات</Button><Button size="sm" variant="secondary" onClick={onReset}><RotateCcw size={14} /> إعادة الضبط</Button><Button size="sm" variant="quiet" onClick={onClearSearch} disabled={!draft.search && !applied.search}><Search size={14} /> مسح البحث</Button></div></div>
      <div className="report-filter-grid">
        {fields.map((field) => {
          if (field.id === 'dateRange') {
            return (
              <div className="report-date-filter" key={field.id}>
                <Field label="مصدر التاريخ" hint="التاريخ يُقرأ من السجل والحقل المحددين أدناه.">
                  <SelectInput value={selectedSource} onChange={(event) => updateDate(event.target.value, dateFrom, dateTo)} aria-label="مصدر التاريخ">
                    {dateSources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
                  </SelectInput>
                </Field>
                <Field label="من تاريخ"><TextInput type="date" value={dateFrom} onChange={(event) => updateDate(selectedSource, event.target.value, dateTo)} aria-label="من تاريخ" /></Field>
                <Field label="إلى تاريخ"><TextInput type="date" value={dateTo} onChange={(event) => updateDate(selectedSource, dateFrom, event.target.value)} aria-label="إلى تاريخ" /></Field>
              </div>
            );
          }
          const label = fieldLabel(field, profileId);
          const isSelect = field.kind === 'select';
          if (isSelect) {
            const options = optionsForField(field.id, settings);
            const lockedDepartment = hideDepartment && field.id === 'department';
            return (
              <Field key={field.id} label={label}>
                <SelectInput value={fieldValue(draft, field.id)} onChange={(event) => update(field.id, event.target.value)} disabled={lockedDepartment} aria-label={label}>
                  <option value="all">{lockedDepartment ? 'يحدد بحسب التقرير الحالي' : field.id === 'department' ? 'كل الأقسام' : 'الكل'}</option>
                  {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </SelectInput>
              </Field>
            );
          }
          return (
            <Field key={field.id} label={label}>
              <TextInput value={fieldValue(draft, field.id)} onChange={(event) => update(field.id, event.target.value)} placeholder={field.id === 'search' ? 'مرجع، جهة، اسم صنف…' : `اكتب ${field.label}`} aria-label={label} />
            </Field>
          );
        })}
      </div>
      {active.length > 0 && (
        <div className="report-active-filters" aria-label="المرشحات المطبقة">
          <strong>المطبق:</strong>
          {active.map((id) => (
            <button className="report-filter-chip" type="button" key={id} onClick={() => onRemoveFilter(id)} aria-label={`إزالة المرشح ${id}`}>
              {activeFilterLabel(id, applied, profileId, settings)} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
