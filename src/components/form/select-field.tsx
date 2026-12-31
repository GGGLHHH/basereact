import { fieldErrors, useFieldContext } from '@gedatou/cadenza-form'
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from '@gedatou/cadenza-ui'
import type { ComponentProps, ReactNode } from 'react'

import { Field, FieldError, FieldLabel } from '@/components/field'
import { defined } from '@/lib/defined'
import { cn } from '@/lib/utils'

import type { BaseAppFieldProps, FormSelectFieldOption } from './field-helpers'
import { hasNode, useFieldIds } from './field-helpers'

interface SelectFieldProps
  extends
    BaseAppFieldProps,
    Omit<ComponentProps<typeof SelectTrigger>, 'aria-describedby' | 'aria-invalid' | 'children'> {
  disabled?: boolean
  options: FormSelectFieldOption[]
  placeholder: ReactNode
}

// 不和 ./fields 放一起:下拉框带着弹层定位(压缩后约 35 KB),放一起的话登录页这种用不到的表单也得下
// (见 ./text-form)。
export function SelectField({
  className,
  disabled,
  errorClassName,
  fieldClassName,
  label,
  labelClassName,
  options,
  placeholder,
  required,
  ...triggerProps
}: SelectFieldProps) {
  const field = useFieldContext<string>()
  const { controlId, errorId, invalid } = useFieldIds(field)

  return (
    <Field data-invalid={invalid} className={fieldClassName}>
      {hasNode(label) ? (
        <FieldLabel htmlFor={controlId} {...defined({ required, className: labelClassName })}>
          {label}
        </FieldLabel>
      ) : null}
      <Select
        disabled={disabled}
        items={options}
        value={field.state.value ?? ''}
        // cadenza 单选清空给的是 null(不是空串),第二参是 eventDetails。
        // 字段值仍统一用空串表示「未选」,所以在这里归一化。
        onValueChange={value => field.handleChange(value ?? '')}
        onOpenChange={open => {
          // Closing the popup is the select's "blur": marks isBlurred so
          // errors surface like the text fields' onBlur does.
          if (!open) {
            field.handleBlur()
          }
        }}
      >
        <SelectTrigger
          {...triggerProps}
          id={controlId}
          className={cn('w-full', className)}
          onBlur={field.handleBlur}
          aria-describedby={errorId}
          aria-invalid={invalid}
          aria-required={required || undefined}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectPopup>
          {options.map(option => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      <FieldError id={errorId} className={errorClassName} errors={fieldErrors(field)} />
    </Field>
  )
}
