// 给 light-button.tsx 按需加载的那一块:cadenza 的按钮,连同它背后的动画库。
// 单独成文件,是为了 import() 只带走这两个组件 —— 直接 import() 整个 cadenza-ui 会把全库打成一块。
export { Button, LinkButton } from '@gedatou/cadenza-ui'
