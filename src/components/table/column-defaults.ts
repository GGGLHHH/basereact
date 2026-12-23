import type { DataTableColumn } from '@gedatou/cadenza-ui'

/** 没写宽度的列(剧名、用户名这类长文本)最多这么宽,再长就截断 / 折行,不把别的列挤出视野。 */
export const DEFAULT_COLUMN_MAX_WIDTH = 480

/**
 * 每一列的兜底:没写 width / maxWidth 的列限宽 {@link DEFAULT_COLUMN_MAX_WIDTH};所有单元格允许在任意位置断行
 * (一长串不带空格的英文、链接、账号也不会撑出格子),还放不下的(不换行的金额、徽标)裁在格子里,
 * 不压到旁边的列上。列自己写了的照列的。
 */
export function withColumnDefaults<T>(columns: DataTableColumn<T>[]): DataTableColumn<T>[] {
  return columns.map(column => ({
    ...column,
    ...(column.width === undefined && column.maxWidth === undefined
      ? { maxWidth: DEFAULT_COLUMN_MAX_WIDTH }
      : {}),
    className:
      column.className === undefined
        ? 'overflow-hidden wrap-anywhere'
        : `overflow-hidden wrap-anywhere ${column.className}`,
  }))
}
