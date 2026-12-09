import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShipmentAggregate, ShipmentRecord } from '../../domain/types';
import { createEmptyAggregate } from '../../domain/createAggregate';
import { saveAggregate } from '../../db/repository';
import WorkflowPage from './WorkflowPage';

vi.mock('../../db/repository', () => ({
  appendAuditLog: vi.fn(),
  getAggregate: vi.fn(),
  issueLocalPermit: vi.fn(),
  issueLocalRelease: vi.fn(),
  saveAggregate: vi.fn(),
}));

vi.mock('./StageOne', () => ({
  default: ({
    aggregate,
    onShipmentChange,
  }: {
    aggregate: ShipmentAggregate;
    onShipmentChange: (patch: Partial<ShipmentRecord>) => void;
  }) => (
    <label>
      اسم الجهة للاختبار
      <input
        aria-label="اسم الجهة للاختبار"
        value={aggregate.shipment.entityName}
        onChange={(event) => onShipmentChange({ entityName: event.currentTarget.value })}
      />
    </label>
  ),
}));

const mockedSaveAggregate = vi.mocked(saveAggregate);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

describe('WorkflowPage local-save recovery', () => {
  beforeEach(() => {
    mockedSaveAggregate.mockReset();
  });

  it('keeps edits made during a save retry dirty and autosaves the newest snapshot', async () => {
    const retry = deferred<ShipmentAggregate>();
    mockedSaveAggregate
      .mockRejectedValueOnce(new Error('storage quota'))
      .mockImplementationOnce(() => retry.promise)
      .mockImplementation(async (aggregate) => aggregate);

    render(
      <WorkflowPage
        initialAggregate={createEmptyAggregate()}
        onBack={vi.fn()}
        onChanged={vi.fn()}
        notify={vi.fn()}
        onImport={vi.fn()}
        onTemplate={vi.fn()}
        onExport={vi.fn()}
      />,
    );

    const nameField = screen.getByRole('textbox', { name: 'اسم الجهة للاختبار' });
    fireEvent.change(nameField, { target: { value: 'النسخة الأولى' } });

    expect(await screen.findByText('storage quota')).toBeInTheDocument();
    await waitFor(() => expect(mockedSaveAggregate).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    await waitFor(() => expect(mockedSaveAggregate).toHaveBeenCalledTimes(2));

    fireEvent.change(nameField, { target: { value: 'تعديل أحدث' } });
    const retrySnapshot = mockedSaveAggregate.mock.calls[1][0];

    await act(async () => {
      retry.resolve(retrySnapshot);
      await retry.promise;
    });

    const pendingNavigation = new Event('beforeunload', { cancelable: true });
    act(() => { window.dispatchEvent(pendingNavigation); });
    expect(pendingNavigation.defaultPrevented).toBe(true);

    await waitFor(() => expect(mockedSaveAggregate).toHaveBeenCalledTimes(3));
    expect(mockedSaveAggregate.mock.calls[2][0].shipment.entityName).toBe('تعديل أحدث');
  });
});
