import type { PointerEvent } from 'react'
import { useState } from 'react'

/**
 * 和 PlayOnHover 一样的效果,给表格行这种一页有几十上百个的地方用:`hover` 展开到宿主上,`playing` 交给图标的
 * `animate`。第一次悬停之前 `playing` 是 undefined,图标只是一张静止的图 —— PlayOnHover 从一开始就给每个图标
 * 建动画控制器、盯着它在不在视口里,一百行的账号表要为此多挂 3400 个组件,挂好以后还得整体再更新一遍。
 */
export function useHoverPlay() {
  const [playing, setPlaying] = useState<boolean>()
  return {
    hover: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType !== 'touch') {
          setPlaying(true)
        }
      },
      onPointerLeave: () => setPlaying(current => (current === undefined ? undefined : false)),
    },
    playing,
  }
}
