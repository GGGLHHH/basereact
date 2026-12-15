/**
 * 页面属于哪一边:`/admin` 开头的是后台,其余都算公开站(落点见 src/site.ts)。
 * 会话结束、没有租户时往哪跳,都按这个分。
 */
export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/')
}
