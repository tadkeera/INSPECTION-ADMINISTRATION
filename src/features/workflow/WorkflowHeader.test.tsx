import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WorkflowHeader from './WorkflowHeader';
import { createEmptyAggregate, createEmptyItem } from '../../domain/createAggregate';
import { completeStage } from '../../domain/workflow';

describe('workflow stage navigation', () => {
  it('marks the current step and keeps later stages locked on an empty draft', () => {
    const aggregate = createEmptyAggregate('medicines');
    render(<WorkflowHeader aggregate={aggregate} activeStage={1} saveState="saved" onBack={vi.fn()} onStage={vi.fn()} />);

    expect(screen.getByRole('progressbar', { name: 'المراحل المعتمدة محلياً' })).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByRole('button', { name: 'المرحلة 1: التسجيل — الحالية' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'المرحلة 2: التفتيش الميداني — مقفلة' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'المرحلة 5: الإفراج والنقل المحلي — مقفلة' })).toBeDisabled();
  });

  it('opens only the next stage after the unchanged registration validation passes', () => {
    const aggregate = createEmptyAggregate('medicines');
    aggregate.shipment.entityName = 'جهة اختبار';
    aggregate.shipment.supplierName = 'مورد اختبار';
    const item = createEmptyItem(aggregate.shipment.id);
    item.invoiceNo = 'INV-1';
    item.itemName = 'صنف اختبار';
    item.batchNo = 'B-1';
    aggregate.items.push(item);
    const registered = completeStage(aggregate, 1);

    render(<WorkflowHeader aggregate={registered} activeStage={2} saveState="saved" onBack={vi.fn()} onStage={vi.fn()} />);

    expect(screen.getByRole('progressbar', { name: 'المراحل المعتمدة محلياً' })).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('button', { name: 'المرحلة 1: التسجيل — مكتملة' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'المرحلة 2: التفتيش الميداني — الحالية' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'المرحلة 2: التفتيش الميداني — الحالية' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'المرحلة 3: الوصول والتفريغ — مقفلة' })).toBeDisabled();
  });

  it('routes a click through the provided stage-navigation callback', async () => {
    const user = userEvent.setup();
    const aggregate = createEmptyAggregate('medicines');
    aggregate.shipment.entityName = 'جهة اختبار';
    aggregate.shipment.supplierName = 'مورد اختبار';
    const item = createEmptyItem(aggregate.shipment.id);
    item.invoiceNo = 'INV-1';
    item.itemName = 'صنف اختبار';
    item.batchNo = 'B-1';
    aggregate.items.push(item);
    const registered = completeStage(aggregate, 1);
    const onStage = vi.fn();
    render(<WorkflowHeader aggregate={registered} activeStage={2} saveState="saved" onBack={vi.fn()} onStage={onStage} />);

    await user.click(screen.getByRole('button', { name: 'المرحلة 1: التسجيل — مكتملة' }));
    expect(onStage).toHaveBeenCalledWith(1);
  });
});
