import type { ShipmentAggregate, WorkflowStatus } from './types';
import { canIssueLocalRelease, isStage1Complete, isStage2Complete, isStage3Complete, isStage4Complete, validateStage1, validateStage2, validateStage3, validateStage4 } from './validation';
import { registrationFingerprint, fieldInspectionFingerprint, warehouseFingerprint, laboratoryFingerprint, releaseSourceFingerprint } from './fingerprint';
import { nowIso } from '../utils/date';

export type WorkflowStage = 1 | 2 | 3 | 4 | 5;

export function completeStage(aggregate: ShipmentAggregate, stage: WorkflowStage): ShipmentAggregate {
  const validation = stage === 1 ? validateStage1(aggregate)
    : stage === 2 ? validateStage2(aggregate)
      : stage === 3 ? validateStage3(aggregate)
        : stage === 4 ? validateStage4(aggregate)
          : canIssueLocalRelease(aggregate);
  if (!validation.valid) throw new Error(validation.errors.join('\n'));

  const next = structuredClone(aggregate);
  const completedAt = nowIso();
  const workflow = { ...next.shipment.workflow };
  if (stage === 1) {
    workflow.stage1 = { completedAt, snapshotHash: registrationFingerprint(next) };
  } else if (stage === 2) {
    workflow.stage2 = {
      completedAt,
      snapshotHash: fieldInspectionFingerprint(next),
      dependsOnHash: registrationFingerprint(next),
    };
  } else if (stage === 3) {
    workflow.stage3 = {
      completedAt,
      snapshotHash: warehouseFingerprint(next),
      dependsOnHash: fieldInspectionFingerprint(next),
    };
  } else if (stage === 4) {
    workflow.stage4 = {
      completedAt,
      snapshotHash: laboratoryFingerprint(next),
      dependsOnHash: warehouseFingerprint(next),
    };
  } else {
    workflow.stage5 = {
      completedAt,
      snapshotHash: releaseSourceFingerprint(next),
      dependsOnHash: laboratoryFingerprint(next),
    };
  }
  const status = getWorkflowStatus({ ...next, shipment: { ...next.shipment, workflow } });
  next.shipment = { ...next.shipment, workflow, workflowStatus: status, updatedAt: completedAt };
  return next;
}

export function getWorkflowStatus(aggregate: ShipmentAggregate): WorkflowStatus {
  if (aggregate.releaseCertificate) return 'released_local';
  if (isStage4Complete(aggregate)) return 'laboratory_complete';
  if (isStage3Complete(aggregate)) return 'warehouse_complete';
  if (isStage2Complete(aggregate)) return 'field_complete';
  if (isStage1Complete(aggregate)) return 'registration_complete';
  return 'draft';
}

export function getStageAvailability(aggregate: ShipmentAggregate, stage: WorkflowStage): boolean {
  if (stage === 1) return true;
  if (stage === 2) return isStage1Complete(aggregate);
  if (stage === 3) return isStage2Complete(aggregate);
  if (stage === 4) return isStage3Complete(aggregate);
  return isStage4Complete(aggregate);
}

export function canIssuePermitForItem(aggregate: ShipmentAggregate, itemId: string): boolean {
  if (!aggregate.releaseCertificate || !canIssueLocalRelease(aggregate).valid) return false;
  const itemInspection = aggregate.itemInspections.find((inspection) => inspection.itemId === itemId);
  const labResult = aggregate.laboratoryResults.find((result) => result.itemId === itemId);
  return itemInspection?.status === 'conforming' && labResult?.status === 'conforming';
}
