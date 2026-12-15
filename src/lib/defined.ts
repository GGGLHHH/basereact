type UndefinedKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T]

type Defined<T> = Omit<T, UndefinedKeys<T>> & {
  [K in UndefinedKeys<T>]?: Exclude<T[K], undefined>
}

/**
 * 去掉值是 undefined 的键。
 *
 * tsconfig 开了 exactOptionalPropertyTypes:`x?: T` 只表示「可以不写」,不能写 `x: undefined`。把可能是
 * undefined 的值交给第三方组件或生成的 client 时用它:`<Button {...defined({ className })} />`。
 * 自己的类型如果本来就接受 undefined,直接写成 `x?: T | undefined`,不用它。
 */
export function defined<T extends object>(value: T): Defined<T> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 过滤掉的正是类型里去掉的那些
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Defined<T>
}
