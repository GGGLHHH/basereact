import { Spinner } from '@/components/spinner'

/**
 * 公开站里要登录的页面,守卫还没放行时的占位(壳里的内容区)。
 *
 * 占位单独成文件,不和页面写在一起:路由插件只把 `component` 拆成按需加载的块,`pendingComponent` 留在首屏里 ——
 * 同一个文件的话,整个页面会跟着占位进每个页面的首屏(`src/routes/-route-files.test.ts` 守着)。
 */
export function FrontendPending() {
  return (
    <div className='flex flex-1 items-center justify-center'>
      <Spinner className='size-6' />
    </div>
  )
}
