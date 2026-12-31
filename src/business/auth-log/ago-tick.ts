import { createContext } from 'react'

/**
 * 值每换一次,事件表里的「多久以前」(`table/ago.tsx`)就重算一次 —— 只重渲染那几个字,不带上整张表。
 * 登录日志页放的是事件流:来一条事件算一次。没有提供时只在表自己渲染时算。
 */
export const AgoTickContext = createContext<unknown>(undefined)
