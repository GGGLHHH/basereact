interface ImportMetaEnv {
  /** 前端版本号(部署包里是前端仓库的提交号),构建时由 Dockerfile 传入;平时没有。 */
  readonly VITE_APP_RELEASE?: string
}
