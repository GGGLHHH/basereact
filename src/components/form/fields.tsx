import { fieldErrors, useFieldContext, useFormContext } from '@gedatou/cadenza-form'
import { EyeIcon, EyeOffIcon } from '@gedatou/cadenza-icons'
import {
  Button,
  Input,
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@gedatou/cadenza-ui'
import type { ComponentProps, ReactNode } from 'react'
import { use, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DirtyFormsContext } from '@/components/feedback/dirty-forms'
import { ReportDirty } from '@/components/feedback/report-dirty'
import { Field, FieldError, FieldLabel } from '@/components/field'
import { PlayOnHover } from '@/components/icon-motion'
import { useHydrated } from '@/hooks/use-hydrated'
import { defined } from '@/lib/defined'
import { cn } from '@/lib/utils'

import type { FormSelectFieldOption } from './field-helpers'
import { hasNode, useFieldIds } from './field-helpers'

interface BaseAppFieldProps {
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

interface TextFieldProps
  extends
    BaseAppFieldProps,
    Omit<
      ComponentProps<typeof Input>,
      | 'aria-describedby'
      | 'aria-invalid'
      | 'id'
      | 'name'
      | 'onBlur'
      | 'onChange'
      | 'ref'
      | 'required'
      | 'value'
    > {
  endAdornment?: ReactNode
  startAdornment?: ReactNode
}

interface PasswordFieldProps extends Omit<TextFieldProps, 'endAdornment' | 'type'> {
  toggleLabel?: string
}

interface SelectFieldProps
  extends
    BaseAppFieldProps,
    Omit<ComponentProps<typeof SelectTrigger>, 'aria-describedby' | 'aria-invalid' | 'children'> {
  disabled?: boolean
  options: FormSelectFieldOption[]
  placeholder: ReactNode
}

interface SubmitButtonProps extends ComponentProps<typeof Button> {
  /** 没改过就点不动。弹窗(FormDialog)、包了 UnsavedFormsGuard 的页面里默认是;默认值就能交的传 false。 */
  needsChange?: boolean
  pending?: boolean
  /** 提交中换成的字;不给就是转圈。 */
  pendingLabel?: ReactNode
}

export function TextField({
  className,
  controlClassName,
  endAdornment,
  errorClassName,
  fieldClassName,
  label,
  labelEnd,
  labelClassName,
  labelRowClassName,
  required,
  startAdornment,
  ...props
}: TextFieldProps) {
  const field = useFieldContext<string>()
  const { controlId, errorId, invalid } = useFieldIds(field)
  // 把「脚本接管之前就写进输入框的字」接进表单 state。SSR 的页面上,用户手快、或者密码管理器在加载时自动填充,
  // 都发生在水合之前:DOM 里有值,受控输入的 state 还是初始值 —— 看着填了,提交却报必填。
  // 挂载后对一次:DOM 有值而 state 是空的,以 DOM 为准。只对一次(之后 DOM 一直跟着 state 走)。
  const inputRef = useRef<HTMLInputElement>(null)
  const prefillCheckedRef = useRef(false)
  useEffect(() => {
    if (prefillCheckedRef.current) {
      return
    }
    prefillCheckedRef.current = true
    const prefilled = inputRef.current?.value ?? ''
    if (prefilled !== '' && (field.state.value ?? '') === '') {
      field.handleChange(prefilled)
    }
  })
  const input = (
    <Input
      {...props}
      ref={inputRef}
      id={controlId}
      name={field.name}
      className={className}
      value={field.state.value ?? ''}
      onBlur={field.handleBlur}
      onChange={event => field.handleChange(event.target.value)}
      aria-describedby={errorId}
      aria-invalid={invalid}
      aria-required={required || undefined}
    />
  )
  const hasControlWrapper =
    (controlClassName !== undefined && controlClassName !== '') ||
    hasNode(startAdornment) ||
    hasNode(endAdornment)

  return (
    <Field data-invalid={invalid} className={fieldClassName}>
      {hasNode(label) || hasNode(labelEnd) ? (
        <div
          className={cn(
            hasNode(labelEnd) && 'flex items-center justify-between',
            labelRowClassName,
          )}
        >
          {hasNode(label) ? (
            <FieldLabel htmlFor={controlId} {...defined({ required, className: labelClassName })}>
              {label}
            </FieldLabel>
          ) : null}
          {labelEnd}
        </div>
      ) : null}
      {hasControlWrapper ? (
        <div className={cn('relative', controlClassName)}>
          {startAdornment}
          {input}
          {endAdornment}
        </div>
      ) : (
        input
      )}
      <FieldError id={errorId} className={errorClassName} errors={fieldErrors(field)} />
    </Field>
  )
}

export function PasswordField({
  className,
  controlClassName,
  toggleLabel,
  ...props
}: PasswordFieldProps) {
  const { t } = useTranslation()
  const [isVisible, setIsVisible] = useState(false)

  return (
    <TextField
      {...props}
      className={cn('pr-9', className)}
      controlClassName={cn('relative', controlClassName)}
      endAdornment={
        <PlayOnHover>
          <button
            type='button'
            aria-label={toggleLabel ?? t('form.togglePassword')}
            aria-pressed={isVisible}
            className='absolute top-1/2 right-1 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors outline-none select-none hover:bg-foreground/10 hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50'
            onClick={() => setIsVisible(value => !value)}
          >
            {isVisible ? <EyeOffIcon className='size-4' /> : <EyeIcon className='size-4' />}
          </button>
        </PlayOnHover>
      }
      type={isVisible ? 'text' : 'password'}
    />
  )
}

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

export function SubmitButton({
  children,
  disabled,
  needsChange,
  pending,
  pendingLabel,
  ...props
}: SubmitButtonProps) {
  const form = useFormContext()
  const guarded = use(DirtyFormsContext) !== null
  // SSR 出来的页面在脚本接管之前就能点:那时 onSubmit 还没挂上,点下去是浏览器的原生表单提交
  // (GET,字段值进地址栏 —— 登录表单的话就是密码)。水合完成前按钮保持禁用,回车提交也一并挡住。
  const hydrated = useHydrated()

  return (
    <form.Subscribe
      selector={state => ({ isSubmitting: state.isSubmitting, unchanged: state.isDefaultValue })}
    >
      {({ isSubmitting, unchanged }) => (
        <>
          <ReportDirty dirty={!unchanged} />
          <Button
            // base-ui Button defaults native buttons to type='button'; a submit
            // button must opt back in or clicks won't submit the form.
            type='submit'
            {...props}
            disabled={
              disabled ||
              pending ||
              isSubmitting ||
              !hydrated ||
              ((needsChange ?? guarded) && unchanged)
            }
            pending={(pending || isSubmitting) && !hasNode(pendingLabel)}
          >
            {(pending || isSubmitting) && hasNode(pendingLabel) ? pendingLabel : children}
          </Button>
        </>
      )}
    </form.Subscribe>
  )
}
