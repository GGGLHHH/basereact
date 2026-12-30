import {
  CircleCheckIcon,
  InfoIcon,
  LoaderIcon,
  OctagonAlertIcon,
  TriangleAlertIcon,
} from '@gedatou/cadenza-icons'

// 单独成文件:动画图标带着整个动画库,由 Toaster 按需加载(见 toaster.tsx)。
// 状态图标随 toast 出现播一遍;加载中一直循环(Loader 自己就是转圈动画)。
export const TOAST_ICONS = {
  success: <CircleCheckIcon animate className='size-5' />,
  info: <InfoIcon animate className='size-5' />,
  warning: <TriangleAlertIcon animate className='size-5' />,
  error: <OctagonAlertIcon animate className='size-5' />,
  loading: <LoaderIcon animate loop className='size-5' />,
}
