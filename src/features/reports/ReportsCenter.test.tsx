import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ReportsCenter from './ReportsCenter';
import { reportEngine } from './reportEngine';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('reports center read states', () => {
  it('shows a local loading state while the readonly snapshot is pending', () => {
    vi.spyOn(reportEngine, 'loadDataset').mockReturnValue(new Promise(() => undefined));
    render(<ReportsCenter onOpenShipment={() => undefined} />);
    expect(screen.getByText('جارٍ قراءة جداول IndexedDB المحلية…')).toBeInTheDocument();
  });

  it('shows a retryable error state when the local snapshot cannot be read', async () => {
    vi.spyOn(reportEngine, 'loadDataset').mockRejectedValue(new Error('local read failure'));
    render(<ReportsCenter onOpenShipment={() => undefined} />);
    expect(await screen.findByText('local read failure')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('تعذر تحميل التقارير');
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'لا توجد لقطة تقارير متاحة' })).toBeInTheDocument();
  });
});
