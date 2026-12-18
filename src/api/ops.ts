import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type {
  CreateSiteBatchRequest,
  ListSiteBatchesQuery,
  PreviewSiteBatchRequest,
  ReadPanelCertificateRequest,
  UpdatePanelSettingsRequest,
} from '@/generated/api-types'
import {
  createSiteBatch as createSiteBatchApi,
  getPanelSettings as getPanelSettingsApi,
  getSiteBatch as getSiteBatchApi,
  listSiteBatches as listSiteBatchesApi,
  previewSiteBatch as previewSiteBatchApi,
  readPanelCertificate as readPanelCertificateApi,
  testPanelConnection as testPanelConnectionApi,
  updatePanelSettings as updatePanelSettingsApi,
} from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'

/** 有批次在跑时的刷新间隔。后端每个域名每走一步就落库一次,没有推送。 */
const RUNNING_REFETCH_MS = 2000
/** 空闲时也慢慢刷:别的会话提交的批次要能自己冒出来。 */
const IDLE_REFETCH_MS = 10_000

export function usePanelSettings() {
  return useQuery({
    queryFn: ({ signal }) => getPanelSettingsApi({ signal }),
    queryKey: queryKeys.ops.panelSettings(),
  })
}

export function useUpdatePanelSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    // 提交内容里有面板密钥明文,用完就丢,别在 mutation 缓存里留着(默认留 5 分钟)。
    gcTime: 0,
    mutationFn: (request: UpdatePanelSettingsRequest) => updatePanelSettingsApi({ body: request }),
    onSuccess: settings => {
      queryClient.setQueryData(queryKeys.ops.panelSettings(), settings)
    },
  })
}

/** 测的是**存着的**设置。 */
export function useTestPanelConnection() {
  return useMutation({ mutationFn: () => testPanelConnectionApi({}) })
}

/** 只读出证书给人核对,不保存,也不代表信任。 */
export function useReadPanelCertificate() {
  return useMutation({
    mutationFn: (request: ReadPanelCertificateRequest) =>
      readPanelCertificateApi({ body: request }),
  })
}

export function usePreviewSiteBatch() {
  return useMutation({
    mutationFn: (request: PreviewSiteBatchRequest) => previewSiteBatchApi({ body: request }),
  })
}

export function useCreateSiteBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: CreateSiteBatchRequest) => createSiteBatchApi({ body: request }),
    onSuccess: batch => {
      queryClient.setQueryData(queryKeys.ops.batch(batch.id), batch)
    },
    // 409(预览过期 / 刚有一批在跑)时列表也是旧的,所以无论成败都刷新。
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.ops.batches() }),
  })
}

export function useSiteBatches(request: ListSiteBatchesQuery) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => listSiteBatchesApi({ query: request, signal }),
    queryKey: queryKeys.ops.batchList(request),
    refetchInterval: ({ state }) =>
      state.data?.items.some(batch => batch.status === 'running')
        ? RUNNING_REFETCH_MS
        : IDLE_REFETCH_MS,
  })
}

export function useSiteBatch(id: string | undefined) {
  return useQuery({
    enabled: id !== undefined,
    queryFn: ({ signal }) => getSiteBatchApi({ path: { id: id ?? '' }, signal }),
    queryKey: queryKeys.ops.batch(id ?? ''),
    refetchInterval: ({ state }) => (state.data?.status === 'running' ? RUNNING_REFETCH_MS : false),
  })
}
