// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { formProps, useAppForm } from './index'

afterEach(() => {
  cleanup()
})

describe('tanStack app form fields', () => {
  it('binds invalid state and error descriptions to registered input and select fields', async () => {
    const handleSubmit = vi.fn()

    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          category: '',
          name: '',
        },
        validators: {
          onChange: z.object({
            category: z.string().min(1, 'Category is required'),
            name: z.string().min(1, 'Name is required'),
          }),
        },
        onSubmit: handleSubmit,
      })

      return (
        <form {...formProps(form)}>
          <form.AppField name='name'>{field => <field.TextField label='Name' />}</form.AppField>
          <form.AppField name='category'>
            {field => (
              <field.SelectField
                label='Category'
                placeholder='Pick category'
                options={[{ label: 'News', value: 'news' }]}
              />
            )}
          </form.AppField>
          <button type='submit'>Submit</button>
        </form>
      )
    }

    render(<DemoForm />)
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => {
      expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true')
      expect(screen.getByRole('combobox', { name: 'Category' }).getAttribute('aria-invalid')).toBe(
        'true',
      )
    })

    const nameInput = screen.getByLabelText('Name')
    const categoryTrigger = screen.getByRole('combobox', { name: 'Category' })

    // Ids are instance-scoped via useId; assert the aria wiring, not literal values.
    expect(nameInput.getAttribute('aria-describedby')).toBe(
      screen.getByText('Name is required').getAttribute('id'),
    )
    expect(categoryTrigger.getAttribute('aria-describedby')).toBe(
      screen.getByText('Category is required').getAttribute('id'),
    )
    expect(handleSubmit).not.toHaveBeenCalled()
  })

  // formProps 的 noValidate 是唯一挡住原生约束校验的东西:少了它,type='email'
  // 之类的原生约束会在 submit 事件派发之前弹气泡并中止提交,整条门面管线不跑,
  // zod 文案永远没机会出场。
  it('marks the form noValidate so schema validation is the only source of truth', () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: { email: '' },
        validators: { onChange: z.object({ email: z.email('Bad email') }) },
        onSubmit: vi.fn(),
      })

      return (
        <form {...formProps(form)} data-testid='demo'>
          <form.AppField name='email'>
            {field => <field.TextField label='Email' type='email' />}
          </form.AppField>
        </form>
      )
    }

    render(<DemoForm />)

    expect(screen.getByTestId('demo')).toHaveProperty('noValidate', true)
  })

  it('keeps field errors hidden until blur during form-level change validation', async () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          category: '',
          name: '',
        },
        validators: {
          onChange: z.object({
            category: z.string().min(1, 'Category is required'),
            name: z.string().min(1, 'Name is required'),
          }),
        },
        onSubmit: vi.fn(),
      })

      return (
        <form {...formProps(form)}>
          <form.AppField name='name'>{field => <field.TextField label='Name' />}</form.AppField>
          <form.AppField name='category'>
            {field => (
              <field.SelectField
                label='Category'
                placeholder='Pick category'
                options={[{ label: 'News', value: 'news' }]}
              />
            )}
          </form.AppField>
          <button type='submit'>Submit</button>
        </form>
      )
    }

    render(<DemoForm />)

    const nameInput = screen.getByLabelText('Name')
    const categoryTrigger = screen.getByRole('combobox', { name: 'Category' })

    fireEvent.change(nameInput, { target: { value: 'A' } })
    fireEvent.change(nameInput, { target: { value: '' } })

    expect(screen.queryByText('Name is required')).toBeNull()
    expect(nameInput.getAttribute('aria-invalid')).toBe('false')
    expect(categoryTrigger.getAttribute('aria-invalid')).toBe('false')

    fireEvent.blur(nameInput)

    await waitFor(() => {
      expect(screen.getByText('Name is required')).not.toBeNull()
    })

    expect(nameInput.getAttribute('aria-invalid')).toBe('true')
    expect(categoryTrigger.getAttribute('aria-invalid')).toBe('false')
    expect(screen.queryByText('Category is required')).toBeNull()
  })

  it('does not surface errors when a field is only tabbed through without input', () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          name: '',
        },
        validators: {
          onChange: z.object({
            name: z.string().min(1, 'Name is required'),
          }),
        },
        onSubmit: vi.fn(),
      })

      return (
        <form {...formProps(form)}>
          <form.AppField name='name'>{field => <field.TextField label='Name' />}</form.AppField>
        </form>
      )
    }

    render(<DemoForm />)

    const nameInput = screen.getByLabelText('Name')

    fireEvent.blur(nameInput)

    expect(screen.queryByText('Name is required')).toBeNull()
    expect(nameInput.getAttribute('aria-invalid')).toBe('false')
  })

  it('focuses the first invalid control after a failed submit', async () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          category: '',
          name: '',
        },
        validators: {
          onChange: z.object({
            category: z.string().min(1, 'Category is required'),
            name: z.string().min(1, 'Name is required'),
          }),
        },
        onSubmit: vi.fn(),
      })

      return (
        <form {...formProps(form)}>
          <form.AppField name='name'>{field => <field.TextField label='Name' />}</form.AppField>
          <form.AppField name='category'>
            {field => (
              <field.SelectField
                label='Category'
                placeholder='Pick category'
                options={[{ label: 'News', value: 'news' }]}
              />
            )}
          </form.AppField>
          <button type='submit'>Submit</button>
        </form>
      )
    }

    render(<DemoForm />)
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    const nameInput = screen.getByLabelText('Name')

    await waitFor(() => {
      expect(document.activeElement).toBe(nameInput)
    })
  })

  it('displays the selected option label instead of the raw value', async () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          category: '',
        },
        onSubmit: vi.fn(),
      })

      return (
        <form {...formProps(form)}>
          <form.AppField name='category'>
            {field => (
              <field.SelectField
                label='Category'
                placeholder='Pick category'
                options={[
                  { label: 'Delivery Requirements', value: 'delivery_requirements' },
                  { label: 'FAQ', value: 'faq' },
                ]}
              />
            )}
          </form.AppField>
        </form>
      )
    }

    render(<DemoForm />)

    const categoryTrigger = screen.getByRole('combobox', { name: 'Category' })
    fireEvent.click(categoryTrigger)

    const option = await screen.findByRole('option', { name: 'Delivery Requirements' })
    fireEvent.click(option)

    await waitFor(() => {
      expect(categoryTrigger.textContent).toContain('Delivery Requirements')
      expect(categoryTrigger.textContent).not.toContain('delivery_requirements')
    })
  })

  it('uses external pending state in registered submit buttons', () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          name: '',
        },
        onSubmit: vi.fn(),
      })

      return (
        <form.AppForm>
          <form.SubmitButton pending pendingLabel='Saving' type='submit'>
            Save
          </form.SubmitButton>
        </form.AppForm>
      )
    }

    render(<DemoForm />)

    const submitButton = screen.getByRole('button', { name: 'Saving' })

    expect(submitButton.hasAttribute('disabled')).toBe(true)
  })

  it('mounts no hidden spinner on a submit button that changes its label instead', async () => {
    let finish: () => void = () => {}

    function DemoForm() {
      const form = useAppForm({
        defaultValues: { name: 'ok' },
        onSubmit: () =>
          new Promise<void>(resolve => {
            finish = resolve
          }),
      })

      return (
        <form {...formProps(form)}>
          <form.AppForm>
            <form.SubmitButton pendingLabel='Signing in'>Sign in</form.SubmitButton>
          </form.AppForm>
        </form>
      )
    }

    render(<DemoForm />)
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button.querySelector('[data-slot="spinner"]')).toBeNull()

    fireEvent.click(button)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Signing in' }).hasAttribute('disabled')).toBe(true)
    })
    expect(button.querySelector('[data-slot="spinner"]')).toBeNull()

    finish()
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBe(button)
  })

  it('submits the form from SubmitButton without an explicit type', async () => {
    const handleSubmit = vi.fn()

    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          name: 'ok',
        },
        onSubmit: handleSubmit,
      })

      return (
        <form {...formProps(form)}>
          <form.AppForm>
            <form.SubmitButton>Save</form.SubmitButton>
          </form.AppForm>
        </form>
      )
    }

    render(<DemoForm />)

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledTimes(1)
    })
  })

  it('renders SubmitButton disabled on the server and enables it once hydrated', async () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          name: 'ok',
        },
        onSubmit: vi.fn(),
      })

      return (
        <form {...formProps(form)}>
          <form.AppForm>
            <form.SubmitButton>Save</form.SubmitButton>
          </form.AppForm>
        </form>
      )
    }

    // 服务端渲染出来的 HTML:脚本还没接管、onSubmit 还没挂上。这时按钮必须点不动,
    // 否则浏览器按原生表单提交(GET,字段值进地址栏 —— 登录表单的话就是密码)。
    const container = document.createElement('div')
    container.innerHTML = renderToString(<DemoForm />)
    document.body.append(container)
    expect(container.querySelector('button')?.hasAttribute('disabled')).toBe(true)

    // 水合完成后恢复可点。
    render(<DemoForm />, { container, hydrate: true })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(false)
    })
    container.remove()
  })

  it('adopts text entered into a server-rendered field before hydration', async () => {
    const handleSubmit = vi.fn()

    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          name: '',
        },
        onSubmit: ({ value }) => {
          handleSubmit(value)
        },
      })

      return (
        <form {...formProps(form)}>
          <form.AppField name='name'>{field => <field.TextField label='Name' />}</form.AppField>
          <form.AppForm>
            <form.SubmitButton>Save</form.SubmitButton>
          </form.AppForm>
        </form>
      )
    }

    // SSR 的 HTML 已经在页面上:用户手快、或者密码管理器在加载时自动填充,都发生在脚本接管之前。
    // 那时 DOM 里有值,受控输入的 state 还是初始值 —— 不接回来就是「看着填了,提交却报必填」。
    const container = document.createElement('div')
    container.innerHTML = renderToString(<DemoForm />)
    document.body.append(container)
    const input = container.querySelector('input')
    if (input === null) {
      throw new Error('server markup should contain the input')
    }
    input.value = 'typed early'

    render(<DemoForm />, { container, hydrate: true })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(false)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({ name: 'typed early' })
    })
    container.remove()
  })

  it('toggles password field visibility from the trailing icon button', () => {
    function DemoForm() {
      const form = useAppForm({
        defaultValues: {
          password: 'secret',
        },
        onSubmit: vi.fn(),
      })

      return (
        <form.AppField name='password'>
          {field => (
            <field.PasswordField label='Password' toggleLabel='Toggle password visibility' />
          )}
        </form.AppField>
      )
    }

    render(<DemoForm />)

    const passwordInput = screen.getByLabelText('Password')
    const toggleButton = screen.getByRole('button', { name: 'Toggle password visibility' })

    expect(passwordInput.getAttribute('type')).toBe('password')

    fireEvent.click(toggleButton)

    expect(passwordInput.getAttribute('type')).toBe('text')

    fireEvent.click(toggleButton)

    expect(passwordInput.getAttribute('type')).toBe('password')
  })
})
