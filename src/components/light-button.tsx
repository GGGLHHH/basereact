import { buttonVariants } from '@gedatou/cadenza-ui'
import type { LinkProps } from '@tanstack/react-router'
import { Link } from '@tanstack/react-router'
import type { ComponentProps, ReactNode } from 'react'
import { useRef } from 'react'

import { defined } from '@/lib/defined'
import { cn } from '@/lib/utils'

import { useSpringButtons } from './light-button-upgrade'

type ButtonLook = NonNullable<Parameters<typeof buttonVariants>[0]>

interface LightLook {
  children: ReactNode
  size?: ButtonLook['size'] | undefined
  variant?: ButtonLook['variant'] | undefined
}

/**
 * 公开页首屏里的按钮:先画一个样子相同的原生按钮,挂上以后再取 cadenza 的 `Button` 换上(多一个按下去的弹簧)。
 *
 * cadenza 的 `Button` 带着整个动画库。首屏的代码只要引用它,每个新访客都得先下完动画库才能用页面。
 * 后台页面不用这个,直接用 cadenza 的。样子只用 `variant` / `size` 调,不收 `className`。
 * 类名要过一遍 `cn`(cadenza 也是):描边款同时带着透明边框和灰边框,不去重的话出来的是透明的。
 */
export function LightButton({
  children,
  size,
  variant,
  ...props
}: LightLook & Pick<ComponentProps<'button'>, 'disabled' | 'onClick'>) {
  const ref = useRef<HTMLButtonElement>(null)
  const spring = useSpringButtons(ref)
  const look = defined({ size, variant })
  if (spring) {
    return (
      <spring.Button {...look} {...defined(props)}>
        {children}
      </spring.Button>
    )
  }
  return (
    <button
      ref={ref}
      className={cn(buttonVariants(look))}
      data-slot='button'
      type='button'
      {...props}
    >
      {children}
    </button>
  )
}

/** {@link LightButton} 的链接版,对应 cadenza 的 `LinkButton`。 */
export function LightLinkButton({
  children,
  size,
  to,
  variant,
}: LightLook & { to: NonNullable<LinkProps['to']> }) {
  const ref = useRef<HTMLAnchorElement>(null)
  const spring = useSpringButtons(ref)
  const look = defined({ size, variant })
  if (spring) {
    return (
      <spring.LinkButton {...look} render={<Link to={to} />}>
        {children}
      </spring.LinkButton>
    )
  }
  return (
    <Link ref={ref} className={cn(buttonVariants(look))} data-slot='button' to={to}>
      {children}
    </Link>
  )
}
