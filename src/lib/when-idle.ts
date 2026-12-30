/**
 * 浏览器闲下来时做一件不急的事(预取一会儿可能用到的代码块),返回取消函数。
 * 没有 `requestIdleCallback` 的浏览器(旧版 Safari)退回到稍后再做。
 */
export function whenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task)
    return () => window.cancelIdleCallback(id)
  }
  const id = setTimeout(task, 200)
  return () => clearTimeout(id)
}
