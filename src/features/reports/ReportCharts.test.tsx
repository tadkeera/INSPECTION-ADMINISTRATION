import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReportMetricRow, ReportModuleModel } from './reportCatalog';
import type { ReportSourceRef } from './reportTypes';
import ReportCharts from './ReportCharts';

afterEach(cleanup);

const refs: readonly ReportSourceRef[] = [
  { table: 'shipments', key: 'shipment-1', shipmentId: 'shipment-1' },
  { table: 'shipments', key: 'shipment-2', shipmentId: 'shipment-2' },
];
const departmentMetric: ReportMetricRow = {
  id: 'shipments.department.medicines',
  label: 'الأدوية',
  value: 2,
  unit: 'معاملة',
  sourceRefs: refs,
};
const model: ReportModuleModel = {
  id: 'executive',
  title: 'النظرة التنفيذية',
  description: 'ملخص محلي',
  sections: [{ id: 'executive-distribution', title: 'الأقسام', metrics: [departmentMetric] }],
};

describe('interactive report charts', () => {
  it('offers keyboard-accessible chart buttons and an equivalent source-trace table', async () => {
    const user = userEvent.setup();
    const onTrace = vi.fn();
    render(<ReportCharts model={model} onTrace={onTrace} />);

    expect(screen.getByRole('heading', { name: 'الرسوم التفاعلية' })).toBeInTheDocument();
    const chartGroup = screen.getByRole('group', { name: 'المعاملات حسب القسم' });
    expect(chartGroup).toHaveAccessibleDescription(/عدد سجلات shipments/);
    const chartButton = within(chartGroup).getByRole('button', { name: /عرض سجلات الأدوية في المعاملات حسب القسم/ });
    expect(chartButton).toBeVisible();
    expect(chartButton).toHaveAttribute('type', 'button');

    await user.click(chartButton);
    expect(onTrace).toHaveBeenNthCalledWith(1, refs, 'المعاملات حسب القسم — الأدوية');

    const disclosure = screen.getByText('جدول القيم والمراجع').closest('details');
    expect(disclosure).not.toHaveAttribute('open');
    await user.click(screen.getByText('جدول القيم والمراجع'));
    expect(disclosure).toHaveAttribute('open');

    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'الفئة' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'سجلات المصدر' })).toBeInTheDocument();
    const row = within(table).getByRole('row', { name: /الأدوية/ });
    expect(row).toHaveTextContent('الأدوية');
    expect(row).toHaveTextContent(departmentMetric.value.toLocaleString('ar-YE', { maximumFractionDigits: 3 }));
    expect(row).toHaveTextContent('معاملة');

    await user.click(within(row).getByRole('button', { name: 'المصادر' }));
    expect(onTrace).toHaveBeenNthCalledWith(2, refs, 'المعاملات حسب القسم — الأدوية');
  });

  it('does not display an empty decorative chart when the model has no traceable rows', () => {
    const emptyModel: ReportModuleModel = { ...model, sections: [{ id: 'executive-distribution', title: 'الأقسام', metrics: [] }] };
    const { container } = render(<ReportCharts model={emptyModel} onTrace={() => undefined} />);
    expect(container.querySelector('.report-charts-section')).not.toBeInTheDocument();
  });
});
