import { useEffect, useRef, useState } from 'react'

import type { SearchFieldProps } from '@/components/search-field'
import { SearchField } from '@/components/search-field'

type UrlSearchFieldProps = Omit<
  SearchFieldProps,
  | 'defaultQueryValue'
  | 'defaultValue'
  | 'onQueryValueChange'
  | 'onValueChange'
  | 'queryValue'
  | 'value'
> & {
  /** URL 里现在的值(已归一化:空 = undefined)。 */
  value: string | undefined
  /** 输入停顿后提交(trim 过,空串 → undefined)。 */
  onCommit: (value: string | undefined) => void
}

/**
 * 和 URL search 同步的搜索框:输入防抖后写进 URL;URL 被外面改了(点侧边栏、前进后退、点了表格里的链接)
 * 时跟着变。只用 defaultValue 的话框里会留着旧字,和实际的筛选对不上。
 *
 * 不用 key 重建:输入停顿一下就会提交,重建会换掉正在打字的输入框、丢焦点。
 *
 * 提交和 URL 更新之间有间隔,这期间用户可能还在打字:URL 追上来的是自己刚提交的值时不动框
 * (`inFlight` 记着提交了、URL 还没跟上的值),只有别处改的才写回框里。
 */
export function UrlSearchField({ onCommit, value, ...props }: UrlSearchFieldProps) {
  const [text, setText] = useState(value ?? '')
  const [synced, setSynced] = useState(value)
  const [inFlight, setInFlight] = useState<readonly (string | undefined)[]>([])
  if (value !== synced) {
    setSynced(value)
    const echo = inFlight.indexOf(value)
    // 自己提交的:它和比它更早的都算到了(连着几次跳转可能只渲染最后一次);别处改的:都作废。
    setInFlight(echo === -1 ? [] : inFlight.slice(echo + 1))
    if (echo === -1) {
      setText(value ?? '')
    }
  }

  // 框里最新的字:防抖到点时用来认出「过期的提交」。
  const textRef = useRef(text)
  useEffect(() => {
    textRef.current = text
  }, [text])

  return (
    <SearchField
      {...props}
      value={text}
      onQueryValueChange={next => {
        // 打了字、还没到提交的时候 URL 被别处改了,框里已经换成新的:那次提交作废,不把旧字写回 URL。
        if ((next ?? '') !== textRef.current.trim()) {
          return
        }
        if (next !== (inFlight.length === 0 ? value : inFlight.at(-1))) {
          setInFlight([...inFlight, next])
        }
        onCommit(next)
      }}
      onValueChange={next => {
        textRef.current = next
        setText(next)
      }}
    />
  )
}
