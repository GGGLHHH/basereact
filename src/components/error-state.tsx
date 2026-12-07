import type { LinkProps } from '@tanstack/react-router'
import { Button, LinkButton } from '@gedatou/cadenza-ui'
import { Link, useRouter } from '@tanstack/react-router'

import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

interface ErrorStateProps {
  className?: string
  code: string
  description: string
  /** Home 按钮去向;admin 壳内的错误页传 /admin/home,默认站点首页。注册路由表强类型,写错路径编译期报。 */
  homeTo?: LinkProps['to']
  title: string
}

export function ErrorState({ className, code, description, homeTo = '/', title }: ErrorStateProps) {
  const { t } = useTranslation()
  const router = useRouter()
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 text-center', className)}>
      <p className='font-heading text-7xl font-bold text-muted-foreground/40'>{code}</p>
      <h1 className='text-xl font-semibold'>{title}</h1>
      <p className='text-sm text-muted-foreground'>{description}</p>
      <div className='mt-3 flex gap-2'>
        <Button
          variant='outline'
          onClick={() => router.history.back()}
        >
          {t('action.goBack')}
        </Button>
        <LinkButton render={<Link to={homeTo} />}>{t('action.home')}</LinkButton>
      </div>
    </div>
  )
}

// 全屏变体给独立路由(/404)和根路由 notFoundComponent 用;
// 带 layout 的版本直接在 _shell 子路由里用 ErrorState + flex-1。
//
// 全屏 403(ForbiddenScreen)在 ./forbidden-screen.tsx,不放这里:它带租户切换器,而本文件被根路由
// (__root.tsx 的 notFoundComponent)引用 —— 放一起的话,切换器连同侧边栏、下拉菜单会进每个页面的首屏。
export function NotFoundScreen() {
  const { t } = useTranslation()
  return (
    <ErrorState
      className='min-h-svh'
      code='404'
      title={t('errors.notFound.title')}
      description={t('errors.notFound.description')}
    />
  )
}
