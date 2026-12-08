import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, SlidersHorizontal, X } from 'lucide-react';
import {
  Button,
  SearchField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tag,
} from '@jamiehales/ui-kit/mostlymaking';
import { AppSheet } from '../components/AppDialog';
import ModelGrid from '../components/ModelGrid';
import ModelFilters from '../components/ModelFilters';
import { useFilterOptions, useMetadataDictionaryOverview } from '../lib/queries';
import {
  defaultSort,
  defaultSortOrder,
  emptyFilter,
  type ModelFilter,
  type ModelSort,
  type ModelSortField,
} from '../lib/api';
import styles from './ModelsPage.module.css';

const LIST_FIELDS = [
  'creator',
  'collection',
  'subcollection',
  'category',
  'type',
  'tags',
  'material',
  'fileType',
] as const;

const SORT_FIELDS: { value: ModelSortField; label: string }[] = [
  { value: 'fileDate', label: 'File date' },
  { value: 'name', label: 'Name' },
  { value: 'fileName', label: 'File name' },
  { value: 'fileType', label: 'File type' },
  { value: 'path', label: 'Folder' },
];

function toSort(fieldParam: string | null, orderParam: string | null): ModelSort {
  const field = SORT_FIELDS.find((f) => f.value === fieldParam)?.value ?? defaultSort.field;
  const order =
    orderParam === 'asc' || orderParam === 'desc' ? orderParam : defaultSortOrder(field);
  return { field, order };
}

function toFilter(searchParams: URLSearchParams): ModelFilter {
  const supportedParam = searchParams.get('supported');
  const supported = supportedParam === 'true' ? true : supportedParam === 'false' ? false : null;

  return {
    search: searchParams.get('search') ?? '',
    creator: searchParams.getAll('creator'),
    collection: searchParams.getAll('collection'),
    subcollection: searchParams.getAll('subcollection'),
    tags: searchParams.getAll('tags'),
    category: searchParams.getAll('category'),
    type: searchParams.getAll('type'),
    material: searchParams.getAll('material'),
    fileType: searchParams.getAll('fileType'),
    supported,
  };
}

function toSearchParams(filter: ModelFilter, modelName: string, sort: ModelSort): URLSearchParams {
  const params = new URLSearchParams();
  if (sort.field !== defaultSort.field) params.set('sort', sort.field);
  if (sort.order !== defaultSortOrder(sort.field)) params.set('order', sort.order);
  if (filter.search) params.set('search', filter.search);
  if (modelName) params.set('modelName', modelName);
  for (const field of LIST_FIELDS) {
    for (const value of filter[field]) params.append(field, value);
  }
  if (filter.supported !== null) params.set('supported', String(filter.supported));
  return params;
}

const numberFormat = new Intl.NumberFormat();

function ModelsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = useMemo(() => toFilter(searchParams), [searchParams]);
  const modelName = searchParams.get('modelName') ?? '';
  const sortField = searchParams.get('sort');
  const sortOrder = searchParams.get('order');
  const sort = useMemo(() => toSort(sortField, sortOrder), [sortField, sortOrder]);
  // The page lives in the URL with the search, so going back to it restores both. Changing
  // the search, filters or sort drops it, starting again from the first page.
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '', 10) || 1);
  const setPage = (next: number) => {
    const params = new URLSearchParams(searchParams);
    if (next > 1) params.set('page', String(next));
    else params.delete('page');
    setSearchParams(params);
  };
  const [searchInput, setSearchInput] = useState(filter.search);
  const [total, setTotal] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: filterOptions } = useFilterOptions(filter, modelName);
  const { data: metadataDictionary } = useMetadataDictionaryOverview();

  useEffect(() => {
    setSearchInput(filter.search);
  }, [filter.search]);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const mergedOptions = useMemo(() => {
    if (!filterOptions) return filterOptions;
    const schemaTags = metadataDictionary?.tags.configured.map((v) => v.value) ?? [];
    return { ...filterOptions, tags: [...new Set([...schemaTags, ...filterOptions.tags])] };
  }, [filterOptions, metadataDictionary]);

  const applyFilter = useCallback(
    (next: ModelFilter, nextModelName = modelName) => {
      setSearchParams(toSearchParams(next, nextModelName, sort));
    },
    [modelName, sort, setSearchParams],
  );

  const applySort = (next: ModelSort) => setSearchParams(toSearchParams(filter, modelName, next));
  const ascending = sort.order === 'asc';

  const handleSearchChange = (raw: string) => {
    setSearchInput(raw);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => applyFilter({ ...filter, search: raw }), 250);
  };

  const active: { key: string; label: string; remove: () => void }[] = [];
  if (modelName) {
    active.push({ key: 'modelName', label: modelName, remove: () => applyFilter(filter, '') });
  }
  for (const field of LIST_FIELDS) {
    for (const value of filter[field]) {
      active.push({
        key: `${field}:${value}`,
        label: field === 'fileType' ? value.toUpperCase() : value,
        remove: () => applyFilter({ ...filter, [field]: filter[field].filter((v) => v !== value) }),
      });
    }
  }
  if (filter.supported !== null) {
    active.push({
      key: 'supported',
      label: filter.supported ? 'Supported' : 'Unsupported',
      remove: () => applyFilter({ ...filter, supported: null }),
    });
  }

  const filterCount = active.length;
  const clearFilters = () => applyFilter({ ...emptyFilter, search: filter.search }, '');

  return (
    <div className={styles.layout}>
      {mergedOptions && (
        <ModelFilters value={filter} onChange={applyFilter} options={mergedOptions} />
      )}
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <SearchField
            aria-label="Search models"
            placeholder="Search"
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
            className={styles.search}
          />
          <Button
            variant="secondary"
            className={styles.filtersButton}
            onClick={() => setFiltersOpen(true)}
            aria-label={filterCount > 0 ? `Filters, ${filterCount} on` : 'Filters'}
          >
            <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
            Filters
            {filterCount > 0 && <span className={styles.filterCount}>{filterCount}</span>}
          </Button>
          <div className={styles.spacer} />
          <div className={styles.meta}>
            {total !== null && (
              <span className={styles.count}>
                {numberFormat.format(total)} {total === 1 ? 'model' : 'models'}
              </span>
            )}
            <div className={styles.sort}>
              <Select
                value={sort.field}
                onValueChange={(field: ModelSortField) =>
                  applySort({ field, order: defaultSortOrder(field) })
                }
              >
                <SelectTrigger aria-label="Sort by" className={styles.sortField}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_FIELDS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="secondary"
                icon
                aria-label={ascending ? 'Ascending' : 'Descending'}
                title={ascending ? 'Ascending' : 'Descending'}
                onClick={() => applySort({ ...sort, order: ascending ? 'desc' : 'asc' })}
              >
                {ascending ? (
                  <ArrowUpNarrowWide size={16} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <ArrowDownWideNarrow size={16} strokeWidth={1.5} aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>
        </div>

        {active.length > 0 && (
          <div className={styles.active}>
            {active.map((a) => (
              <Tag key={a.key} asChild>
                <button
                  type="button"
                  className={styles.remove}
                  onClick={a.remove}
                  aria-label={`Remove filter ${a.label}`}
                >
                  {a.label}
                  <X size={12} strokeWidth={2} aria-hidden="true" />
                </button>
              </Tag>
            ))}
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          </div>
        )}

        <ModelGrid
          filter={filter}
          modelName={modelName}
          sort={sort}
          page={page}
          onPageChange={setPage}
          onTotalChange={setTotal}
        />
      </main>

      {mergedOptions && (
        <AppSheet
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          title="Filters"
          side="left"
          footer={
            <>
              <Button variant="ghost" disabled={filterCount === 0} onClick={clearFilters}>
                Clear
              </Button>
              <Button variant="primary" onClick={() => setFiltersOpen(false)}>
                {total === null
                  ? 'Done'
                  : `Show ${numberFormat.format(total)} ${total === 1 ? 'model' : 'models'}`}
              </Button>
            </>
          }
        >
          <ModelFilters
            variant="sheet"
            value={filter}
            onChange={applyFilter}
            options={mergedOptions}
          />
        </AppSheet>
      )}
    </div>
  );
}

export default ModelsPage;
