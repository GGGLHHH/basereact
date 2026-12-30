interface ImportMetaEnv {
  /** 前端版本号(部署包里是前端仓库的提交号),构建时由 Dockerfile 传入;平时没有。 */
  readonly VITE_APP_RELEASE?: string
}

/** 每种语言的文案块地址(scripts/locale-chunks.ts 在构建时填,开发时是空的)。 */
declare module 'virtual:locale-chunks' {
  const chunks: Record<string, string[] | undefined>
  export default chunks
}
