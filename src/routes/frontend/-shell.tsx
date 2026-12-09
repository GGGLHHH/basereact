import { Button } from '@gedatou/cadenza-ui'
import { useQuery } from '@tanstack/react-query'
import { Link, Outlet } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { meSoftQueryOptions, useLogout } from '@/api/auth'
import { getErrorMessage } from '@/lib/api-client'

export function FrontendShell() {
  const { t } = useTranslation(['common', 'route'])
  const { data: me } = useQuery(meSoftQueryOptions)
  // 登出后离开可能已失权的当前页(如 about),回公开首页。
  const logout = useLogout({ to: '/frontend/home' })

  return (
    <div className='flex min-h-svh flex-col'>
      <header className='flex h-14 items-center gap-6 border-b px-6'>
        <nav className='flex items-center gap-4 text-sm'>
          <Link
            to='/frontend/home'
            className='[&.active]:font-semibold'
          >
            {t('route:titles.frontendHome')}
          </Link>
          <Link
            to='/frontend/about'
            className='[&.active]:font-semibold'
          >
            {t('route:titles.frontendAbout')}
          </Link>
        </nav>
        <div className='ml-auto flex items-center gap-3 text-sm'>
          {me
            ? (
                <>
                  {/* 前台不提供切换组织:跟随当前组织(后台切换或登录时决定)。以后按域名 / 配置确定组织时,
                      后端须校验「域名推出的组织 == token 里的组织」。见 spec §4.8。 */}
                  <span className='text-muted-foreground'>{me.username}</span>
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={logout.isPending}
                    onClick={() => logout.mutate(undefined, { onError: error => toast.error(getErrorMessage(error)) })}
                  >
                    {t('frontend.logout')}
                  </Button>
                </>
              )
            : (
                <Link
                  to='/frontend/login'
                  className='[&.active]:font-semibold'
                >
                  {t('route:titles.frontendLogin')}
                </Link>
              )}
        </div>
      </header>
      <main className='flex flex-1 flex-col p-6'>
        <Outlet />
      </main>
    </div>
  )
}
