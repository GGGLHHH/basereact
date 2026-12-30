import type { AnyFieldApi } from '@gedatou/cadenza-form'
import { fieldErrorId, fieldHasError } from '@gedatou/cadenza-form'
import type { ReactNode } from 'react'
import { useId } from 'react'

export interface BaseAppFieldProps {
  controlClassName?: string
  errorClassName?: string
  fieldClassName?: string
  label?: ReactNode
  labelEnd?: ReactNode
  labelRowClassName?: string
  labelClassName?: string | undefined
  /** 星号和 aria-required;不传给原生控件,校验由表单的 schema 做。 */
  required?: boolean
}

export interface FormSelectFieldOption {
  disabled?: boolean
  label: ReactNode
  value: string
}

/**
 * `AnyFieldApi` 的泛型被擦成 any,`name` 也跟着失去类型 —— 但它在运行时始终是
 * 字段路径字符串。收口在这里,useFieldIds 就不必各自断言。
 */
function fieldNameOf(field: AnyFieldApi): string {
  return String(field.name)
}

/**
 * ReactNode 不能直接当条件用(0 会渲染成 "0",却是 falsy)。这里保留原先
 * truthiness 的全部语义,只是写成显式的。
 */
export function hasNode(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== '' && node !== 0
}

/**
 * Instance-scoped ids via useId so two forms sharing a field name on one page
 * never collide on id/htmlFor/aria-describedby.
 *
 * 这是 cadenza-form 没有的一件事:它的 fieldControlProps 直接拿裸 field.name 当
 * DOM id。所以不是替换关系而是叠加 —— 需要 aria-required 推导时写成
 * `{...fieldControlProps(field), id: controlId, 'aria-describedby': errorId}`。
 */
export function useFieldIds(field: AnyFieldApi): {
  controlId: string
  errorId: string
  invalid: boolean
} {
  const reactId = useId()

  const name = fieldNameOf(field)

  return {
    controlId: `${reactId}${name}`,
    errorId: `${reactId}${fieldErrorId(name)}`,
    invalid: fieldHasError(field),
  }
}
