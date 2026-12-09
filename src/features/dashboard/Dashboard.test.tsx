import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Dashboard, { type DashboardStats } from './Dashboard';
import { createEmptyAggregate } from '../../domain/createAggregate';
import type { ShipmentRecord } from '../../domain/types';

const emptyStats: DashboardStats = {
  totalShipments: 0,
  totalItems: 0,
  inProgress: 0,
  locallyReleased: 0,
  byDepartment: { medicines: 0, medical_supplies: 0, raw_materials: 0, organizations: 0 },
};

function shipment(reference: string, overrides: Partial<ShipmentRecord> = {}): ShipmentRecord {
  const record = createEmptyAggregate('medicines').shipment;
  return {
    ...record,
    localReference: reference,
    entityName: `جهة ${reference}`,
    supplierName: `مورد ${reference}`,
    ...overrides,
  };
}

function props(shipments: ShipmentRecord[] = [], overrides: Partial<React.ComponentProps<typeof Dashboard>> = {}) {
  return {
    shipments,
    stats: emptyStats,
    loading: false,
    onNew: vi.fn(),
    onImport: vi.fn(),
    onBackup: vi.fn(),
    onRestore: vi.fn(),
    onExport: vi.fn(),
    onTemplate: vi.fn(),
    onOpen: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  };
}

describe('Dashboard local overview and transaction list', () => {
  it('does not present placeholder zeroes while IndexedDB is still loading', () => {
    const view = render(<Dashboard {...props([], { loading: true })} />);

    expect(screen.getByRole('region', { name: 'ملخص السجلات المحلية' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('جارٍ قراءة قاعدة البيانات المحلية…')).toBeInTheDocument();
    const metricValues = view.container.querySelectorAll<HTMLElement>('.metric-card strong');
    expect(metricValues).toHaveLength(4);
    for (const value of metricValues) expect(value).toHaveTextContent('—');
  });

  it('offers a clear-filter action when search returns no real records', async () => {
    const user = userEvent.setup();
    render(<Dashboard {...props([shipment('LOC-001')])} />);

    await user.type(screen.getByRole('textbox', { name: 'بحث في المعاملات' }), 'لا يوجد سجل بهذا النص');
    expect(screen.getByText('لا توجد نتائج مطابقة للفلاتر الحالية')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /مسح الفلاتر/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /مسح الفلاتر/ }));
    expect(screen.getByText('جهة LOC-001')).toBeInTheDocument();
  });

  it('keeps pagination in range when the local dataset becomes smaller', async () => {
    const user = userEvent.setup();
    const records = Array.from({ length: 17 }, (_, index) => shipment(`LOC-${String(index + 1).padStart(3, '0')}`));
    const initialProps = props(records);
    const { rerender } = render(<Dashboard {...initialProps} />);

    await user.click(screen.getByRole('button', { name: 'التالي' }));
    expect(document.querySelector('.table-footer span[aria-live="polite"]')).toHaveTextContent('صفحة 2 من 2');

    rerender(<Dashboard {...initialProps} shipments={records.slice(0, 3)} />);
    await waitFor(() => expect(document.querySelector('.table-footer span[aria-live="polite"]')).toHaveTextContent('صفحة 1 من 1'));
    expect(screen.getByText('جهة LOC-001')).toBeInTheDocument();
  });

  it('exports the selected local rows and drops selections for deleted records', async () => {
    const user = userEvent.setup();
    const first = shipment('LOC-001');
    const second = shipment('LOC-002');
    const onExport = vi.fn();
    const initialProps = props([first, second], { onExport });
    const { rerender } = render(<Dashboard {...initialProps} />);

    expect(screen.getByRole('button', { name: 'تصدير كل المعاملات' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'تحديد LOC-001' }));
    await user.click(screen.getByRole('checkbox', { name: 'تحديد LOC-002' }));
    expect(screen.getByRole('button', { name: 'تصدير المحدد (2)' })).toBeInTheDocument();

    rerender(<Dashboard {...initialProps} shipments={[second]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'تصدير المحدد (1)' })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'تصدير المحدد (1)' }));
    expect(onExport).toHaveBeenCalledWith([second.id]);
  });
});
