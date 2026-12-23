// @vitest-environment happy-dom

import { Dialog, DialogTitle } from '@gedatou/cadenza-ui'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import zhCommon from '@/i18n/locales/zh-CN/common.json'

import { DialogPopup } from './feedback/dialog-popup'
import { SearchField } from './search-field'
import { Spinner } from './spinner'

// cadenza 的部件自带英文无障碍名称;这里在中文界面下渲染我们的包装,确认读屏听到的都是中文。
const original = i18next.language

beforeAll(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  i18next.addResourceBundle('zh-CN', 'common', zhCommon)
  await i18next.changeLanguage('zh-CN')
})

afterEach(cleanup)

afterAll(async () => {
  await act(async () => {
    await i18next.changeLanguage(original)
  })
  i18next.removeResourceBundle('zh-CN', 'common')
  vi.unstubAllGlobals()
})

describe('cadenza wrappers on a Chinese UI', () => {
  it('names the dialog close button and closes with it', () => {
    const onOpenChange = vi.fn<(open: boolean) => void>()
    render(
      <Dialog open onOpenChange={next => onOpenChange(next)}>
        <DialogPopup>
          <DialogTitle>标题</DialogTitle>
        </DialogPopup>
      </Dialog>,
    )
    const close = screen.getByRole('button', { name: '关闭' })
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
    fireEvent.click(close)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('names the search clear button and clears with it', () => {
    const onQuery = vi.fn<(value: string | undefined) => void>()
    render(
      <SearchField
        aria-label='搜索'
        defaultValue='abc'
        placeholder='搜点什么'
        onQueryValueChange={value => onQuery(value)}
      />,
    )
    expect(screen.getByPlaceholderText('搜点什么')).toHaveProperty('value', 'abc')
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))
    expect(screen.getByRole('searchbox', { name: '搜索' })).toHaveProperty('value', '')
    expect(onQuery).toHaveBeenCalledWith(undefined)
  })

  it('announces the spinner', () => {
    render(<Spinner />)
    expect(screen.getByRole('status', { name: '加载中...' })).toBeTruthy()
  })
})
