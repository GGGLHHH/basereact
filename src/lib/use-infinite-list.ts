import type { QueryKey } from '@tanstack/react-query'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import { defined } from './defined'

/**
 * Cursor pagination response envelope for APIs that expose `next_cursor`.
 * Empty backend pages may return `items: null`; this hook normalizes them.
 */
interface InfiniteCursorPage<TItem> {
  items: TItem[] | null
  nextCursor?: string | undefined
}

/**
 * Cursor pagination fields injected on every page request.
 */
interface InfiniteCursorPaginationParams {
  cursor?: string
  limit: number
  /** Aborts when nobody waits for the page any more. Pass it on to the request. */
  signal: AbortSignal
}

/**
 * Common options for domain-specific infinite list hooks.
 */
export interface BaseInfiniteListOptions {
  /** Page size. Defaults to 20. */
  pageSize?: number | undefined
  /** Forwarded to react-query. */
  enabled?: boolean
  staleTime?: number
  gcTime?: number
}

export interface UseInfiniteCursorListOptions<
  TItem,
  TExtraParams extends object = object,
> extends BaseInfiniteListOptions {
  /** The query key must include meaningful `baseParams` differences. */
  queryKey: QueryKey
  /** Single-page fetcher. The hook merges `limit`, `cursor`, `signal`, and `baseParams`. */
  queryFn: (
    params: TExtraParams & InfiniteCursorPaginationParams,
  ) => Promise<InfiniteCursorPage<TItem>>
  /** Domain filters. Changes must also be reflected in `queryKey`. */
  baseParams?: TExtraParams
}

/**
 * Minimal adapter props consumed by `InfiniteSelect`.
 */
export interface InfiniteSelectAdapterProps<TItem> {
  items: TItem[]
  isLoading: boolean
  isFetchingNextPage: boolean
  hasNextPage: boolean
  isError: boolean
  onLoadMore: () => void
  onRetry: () => void
}

const DEFAULT_PAGE_SIZE = 20

/**
 * Wraps `useInfiniteQuery` for cursor-based list APIs that expose `next_cursor`.
 *
 * Keyset pagination is the fit for select-like infinite scroll: stable under
 * concurrent inserts and O(log n) deep, with no total to compute. APIs that seed
 * the first keyset page with an empty cursor should default it in their `queryFn`
 * (the hook omits `cursor` when there's no page param).
 */
export function useInfiniteCursorList<TItem, TExtraParams extends object = object>(
  options: UseInfiniteCursorListOptions<TItem, TExtraParams>,
): InfiniteSelectAdapterProps<TItem> {
  const {
    queryKey,
    queryFn,
    baseParams,
    pageSize = DEFAULT_PAGE_SIZE,
    enabled,
    staleTime,
    gcTime,
  } = options

  // baseParams、pageSize 由调用方体现在 queryKey 里(见 UseInfiniteCursorListOptions 的说明)。
  // oxlint-disable-next-line tanstack-query/exhaustive-deps -- 同上
  const query = useInfiniteQuery({
    ...defined({ enabled, gcTime, staleTime }),
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      queryFn({
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 没传 baseParams 时 TExtraParams 是缺省的 object
        ...((baseParams ?? {}) as TExtraParams),
        limit: pageSize,
        signal,
        ...(pageParam !== undefined && pageParam !== '' ? { cursor: pageParam } : {}),
      }),
    getNextPageParam: lastPage => lastPage.nextCursor ?? undefined,
  })

  const items = useMemo<TItem[]>(() => {
    if (!query.data) return []
    const out: TItem[] = []
    // `items: null` is how the backend spells an empty page; flatten it as [].
    for (const page of query.data.pages) out.push(...(page.items ?? []))
    return out
  }, [query.data])

  const { fetchNextPage, refetch } = query
  const onLoadMore = useCallback((): void => {
    void fetchNextPage()
  }, [fetchNextPage])
  const onRetry = useCallback((): void => {
    void refetch()
  }, [refetch])

  return useMemo<InfiniteSelectAdapterProps<TItem>>(
    () => ({
      items,
      isLoading: query.isLoading,
      isFetchingNextPage: query.isFetchingNextPage,
      hasNextPage: query.hasNextPage,
      isError: query.isError,
      onLoadMore,
      onRetry,
    }),
    [
      items,
      query.isLoading,
      query.isFetchingNextPage,
      query.hasNextPage,
      query.isError,
      onLoadMore,
      onRetry,
    ],
  )
}
