import {
  ActivityIcon,
  BlocksIcon,
  CalendarDaysIcon,
  ChartColumnIcon,
  FingerprintIcon,
  HouseIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MapPinIcon,
  UsersIcon,
  UsersRoundIcon,
} from '@gedatou/cadenza-icons'

/**
 * 菜单、面包屑的图标:路由的 `staticData.icon` 只写这里的键名,图标组件由后台外壳按键名取。新菜单要用别的图标,在这里加一行。
 *
 * 路由文件里不直接引图标组件:`staticData` 随路由表在**每个页面**首屏加载(和 `validateSearch` 一样拆不走),
 * 引一个动画图标就会把整个动画库带给只看公开页的人。
 */
export const MENU_ICONS = {
  activity: ActivityIcon,
  blocks: BlocksIcon,
  calendarDays: CalendarDaysIcon,
  chartColumn: ChartColumnIcon,
  fingerprint: FingerprintIcon,
  house: HouseIcon,
  layers: LayersIcon,
  layoutDashboard: LayoutDashboardIcon,
  mapPin: MapPinIcon,
  users: UsersIcon,
  usersRound: UsersRoundIcon,
} as const

export type MenuIconName = keyof typeof MENU_ICONS
