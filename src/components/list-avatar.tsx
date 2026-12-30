import { Avatar, AvatarFallback, AvatarImage } from '@gedatou/cadenza-ui'

/**
 * 列表里一行一个的头像:滚到跟前才去取图,一页一百行不会一打开就取一百张原图。没有头像、还没到、没取到都显示首字母。
 *
 * 图和首字母叠在一起(`keepMounted` 时图从一开始就在页面上,浏览器才知道它在不在视口里):图到了盖住首字母,没取到就让开。
 */
export function ListAvatar({
  alt,
  initials,
  src,
}: {
  alt: string
  initials: string
  src: string | null | undefined
}) {
  return (
    <Avatar>
      {src == null || src === '' ? null : (
        <AvatarImage
          keepMounted
          alt={alt}
          className='absolute inset-0 data-error:hidden data-loading:opacity-0'
          decoding='async'
          loading='lazy'
          src={src}
        />
      )}
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  )
}
