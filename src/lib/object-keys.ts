/** 带键类型的 Object.keys。只给字面量对象用:类型上没写的多余键,它也会当成已知键返回。 */
export function objectKeys<T extends object>(value: T): (keyof T & string)[] {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- TypeScript 不收窄 Object.keys,断言集中在这一处
  return Object.keys(value) as (keyof T & string)[]
}
