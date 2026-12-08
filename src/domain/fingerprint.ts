import type { ShipmentAggregate } from './types';

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== 'updatedAt' && key !== 'createdAt' && key !== 'blob')
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashValue(value: unknown): string {
  const input = stableStringify(value);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function registrationFingerprint(aggregate: ShipmentAggregate): string {
  const registrationFields = Object.fromEntries(Object.entries(aggregate.shipment)
    .filter(([key]) => !['workflow', 'workflowStatus', 'updatedAt', 'createdAt'].includes(key)));
  return hashValue({
    shipment: registrationFields,
    containers: aggregate.containers,
    items: aggregate.items,
    documents: aggregate.shippingDocuments.map(({ id, name, mimeType, sizeBytes }) => ({ id, name, mimeType, sizeBytes })),
  });
}

export function fieldInspectionFingerprint(aggregate: ShipmentAggregate): string {
  return hashValue({
    fieldInspection: aggregate.fieldInspection,
    containerInspections: aggregate.containerInspections,
    itemInspections: aggregate.itemInspections,
  });
}

export function warehouseFingerprint(aggregate: ShipmentAggregate): string {
  return hashValue(aggregate.warehouseInspection);
}

export function laboratoryFingerprint(aggregate: ShipmentAggregate): string {
  return hashValue({
    samples: aggregate.samples,
    custodyEvents: aggregate.custodyEvents,
    laboratoryResults: aggregate.laboratoryResults,
  });
}

export function releaseSourceFingerprint(aggregate: ShipmentAggregate): string {
  return hashValue({
    registration: registrationFingerprint(aggregate),
    field: fieldInspectionFingerprint(aggregate),
    warehouse: warehouseFingerprint(aggregate),
    laboratory: laboratoryFingerprint(aggregate),
    workflow: aggregate.shipment.workflow,
  });
}

export function wholeAggregateFingerprint(aggregate: ShipmentAggregate): string {
  return hashValue({
    shipment: aggregate.shipment,
    containers: aggregate.containers,
    items: aggregate.items,
    fieldInspection: aggregate.fieldInspection,
    containerInspections: aggregate.containerInspections,
    itemInspections: aggregate.itemInspections,
    warehouseInspection: aggregate.warehouseInspection,
    samples: aggregate.samples,
    custodyEvents: aggregate.custodyEvents,
    laboratoryResults: aggregate.laboratoryResults,
    releaseCertificate: aggregate.releaseCertificate,
    transportPermits: aggregate.transportPermits,
    documents: aggregate.shippingDocuments.map(({ id, name, mimeType, sizeBytes }) => ({ id, name, mimeType, sizeBytes })),
  });
}
