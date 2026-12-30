import { createFormHook } from '@gedatou/cadenza-form'

import { PasswordField, SubmitButton, TextField } from './fields'

export { formProps } from '@gedatou/cadenza-form'

/**
 * `useAppForm` 去掉下拉框的版本:公开页的表单(登录、注册)用它,首屏不用下弹层定位、下拉列表那几十 KB。
 * 写法和 `useAppForm` 一样,只是没有 `field.SelectField`;后台页面照用 `useAppForm`。
 */
export const useTextForm = createFormHook({
  fieldComponents: { PasswordField, TextField },
  formComponents: { SubmitButton },
}).useAppForm
