import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { EvaluationType, LabStatus } from '../../domain/types';
import { createEmptyAggregate, createEmptyItem } from '../../domain/createAggregate';
import StageFour from './StageFour';

const waitingText = 'تم أخذ عينات وبانتظار فحص المختبر والنتيجة';

function addItemState(
  aggregate: ReturnType<typeof createEmptyAggregate>,
  title: string,
  sampleCollected: boolean | null,
  status: LabStatus,
  evaluationType: EvaluationType,
) {
  const item = createEmptyItem(aggregate.shipment.id);
  item.itemName = title;
  item.batchNo = `LOT-${title}`;
  item.uom = 'علبة';
  aggregate.items.push(item);
  aggregate.itemInspections.push({
    id: `inspection-${item.id}`, shipmentId: item.shipmentId, itemId: item.id,
    status: 'pending', actualQuantity: null, sampleCollected, notes: '',
  });
  aggregate.laboratoryResults.push({
    id: `lab-${item.id}`, shipmentId: item.shipmentId, itemId: item.id, sampleId: null,
    evaluationType, status, testReference: '', procedure: '', testDate: '', evaluator: '', notes: '',
  });
}

function renderStageFour(aggregate: ReturnType<typeof createEmptyAggregate>) {
  return render(<StageFour
    aggregate={aggregate}
    errors={[]}
    onLabChange={vi.fn()}
    onAddSample={vi.fn()}
    onDeleteSample={vi.fn()}
    onAddCustodyEvent={vi.fn()}
    onDeleteCustodyEvent={vi.fn()}
    onSampleCollectedChange={vi.fn()}
    onComplete={vi.fn()}
  />);
}

describe('laboratory waiting presentation', () => {
  it('derives the waiting notice from an explicit sample mark and a pending non-technical result without creating records', () => {
    const aggregate = createEmptyAggregate('medicines');
    addItemState(aggregate, 'دواء اختبار', true, 'pending', 'unset');

    renderStageFour(aggregate);

    expect(screen.getByText(waitingText)).toBeInTheDocument();
    expect(aggregate.samples).toHaveLength(0);
    expect(aggregate.custodyEvents).toHaveLength(0);
    expect(aggregate.laboratoryResults).toHaveLength(1);
    expect(aggregate.laboratoryResults[0]).toMatchObject({ evaluationType: 'unset', status: 'pending', sampleId: null });
  });

  it('does not label unmarked, technical, or completed evaluations as awaiting laboratory results', () => {
    const aggregate = createEmptyAggregate('medicines');
    addItemState(aggregate, 'غير مسجل', false, 'pending', 'unset');
    addItemState(aggregate, 'تقييم فني', true, 'pending', 'technical');
    addItemState(aggregate, 'نتيجة مكتملة', true, 'conforming', 'laboratory');

    renderStageFour(aggregate);

    expect(screen.queryByText(waitingText)).not.toBeInTheDocument();
  });
});
