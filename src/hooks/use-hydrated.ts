import { useSyncExternalStore } from 'react'

function subscribe(): () => void {
  return () => {
    // 没有订阅任何东西,也就没有要取消的。
  }
}

/**
 * 这一次渲染是不是已经由浏览器里的 React 接管。
 *
 * 服务端渲染和水合那一遍是 false,水合完成后变 true;纯客户端渲染(`ssr: false` 的路由)从一开始就是 true。
 *
 * 用在「脚本接管之前不该能操作」的控件上。典型的是 SSR 页面上的提交按钮:那时 onSubmit 还没挂上,
 * 点下去浏览器会按原生表单提交(默认 GET,字段值进地址栏)。
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}
