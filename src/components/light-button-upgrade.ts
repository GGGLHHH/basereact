import type { RefObject } from 'react'
import { createContext, use, useEffect, useState } from 'react'

type SpringButtons = typeof import('./spring-buttons')

/**
 * 去哪里取 cadenza 的按钮;没有提供就一直用原生的。
 *
 * 由根文档提供(routes/-root-document.tsx),不写在这里:`import()` 会把目标块的文件名写进自己所在的块,
 * 这个文件在首屏共用块里,跟着改名的话引用共用块的页面全都要重下(见 scripts/client-chunks.ts)。
 */
export const SpringButtonsContext = createContext<(() => Promise<SpringButtons>) | undefined>(
  undefined,
)

/** cadenza 的按钮,到手之前是 undefined。`ref` 是正顶着的原生按钮。 */
export function useSpringButtons(ref: RefObject<HTMLElement | null>): SpringButtons | undefined {
  const load = use(SpringButtonsContext)
  const [buttons, setButtons] = useState<SpringButtons>()
  useEffect(() => {
    let live = true
    load?.().then(
      loaded => {
        // 换上去会换掉整个 DOM 节点:正被指着、聚焦着的不动它,免得焦点或这一下点击落空。
        if (live && ref.current?.matches(':hover, :focus') === false) {
          setButtons(loaded)
        }
      },
      () => {
        // 没取到(断网、刚发过版):原生按钮照样能用。
      },
    )
    return () => {
      live = false
    }
  }, [load, ref])
  return buttons
}
