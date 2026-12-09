import type { InspectionDatabase } from '../../db/database';
import { db } from '../../db/database';
import type { GroupCountOptions } from './reportAggregations';
import { countAllReportTables, countReportTable, groupReportRowsBy, sumReportRows, summarizeFindingCounts } from './reportAggregations';
import type {
  ReportAggregate, ReportFilterProfileId, ReportFilters, ReportTableName, ReportRowByTable,
  ReportSourceRef, ReportDataset, ReportTableSummary, ReportAnyTableRecord,
} from './reportTypes';
import { filterReportTable, type FilteredReportRows } from './reportFilters';
import {
  describeReportSourceRef, describeReportSourceRefs, loadReportDataset, resolveReportSourceRefs, summarizeReportTables,
} from './reportQueries';

export interface LocalReportEngine {
  loadDataset(): Promise<ReportDataset>;
  filterTable<T extends ReportTableName>(
    dataset: ReportDataset,
    table: T,
    filters?: Partial<ReportFilters>,
    profile?: ReportFilterProfileId,
  ): FilteredReportRows<T>;
  countTable<T extends ReportTableName>(dataset: ReportDataset, table: T, rows?: readonly ReportRowByTable[T][]): ReturnType<typeof countReportTable<T>>;
  groupBy<T extends ReportTableName>(dataset: ReportDataset, options: GroupCountOptions<T>): ReturnType<typeof groupReportRowsBy<T>>;
  sum<T extends ReportTableName>(options: {
    dataset: ReportDataset;
    table: T;
    rows?: readonly ReportRowByTable[T][];
    id: string;
    label: string;
    unit: string;
    getValue: (row: ReportRowByTable[T]) => number | null | undefined;
  }): ReportAggregate;
  tableSummaries(dataset: ReportDataset): ReportTableSummary[];
  tableCounts(dataset: ReportDataset): ReturnType<typeof countAllReportTables>;
  findingCounts(dataset: ReportDataset): ReturnType<typeof summarizeFindingCounts>;
  resolveSources(dataset: ReportDataset, refs: readonly ReportSourceRef[]): ReadonlyMap<string, ReportAnyTableRecord>;
  describeSource(dataset: ReportDataset, ref: ReportSourceRef): ReturnType<typeof describeReportSourceRef>;
  describeSources(dataset: ReportDataset, refs: readonly ReportSourceRef[]): ReturnType<typeof describeReportSourceRefs>;
}

/**
 * A local-only reporting facade. Loading uses one readonly IndexedDB transaction; all other
 * operations are pure in-memory calculations against that captured snapshot.
 */
export function createReportEngine(database: InspectionDatabase = db): LocalReportEngine {
  return {
    loadDataset: () => loadReportDataset(database),
    filterTable: (dataset, table, filters = {}, profile = 'executive') => filterReportTable(dataset, table, filters, profile),
    countTable: (dataset, table, rows) => countReportTable(dataset, table, rows),
    groupBy: (dataset, options) => groupReportRowsBy(dataset, options),
    sum: (options) => sumReportRows(options),
    tableSummaries: summarizeReportTables,
    tableCounts: countAllReportTables,
    findingCounts: summarizeFindingCounts,
    resolveSources: resolveReportSourceRefs,
    describeSource: describeReportSourceRef,
    describeSources: describeReportSourceRefs,
  };
}

export const reportEngine = createReportEngine();
