/** 经 API 上传(multipart)单个文件的上限,和后端一致;超过的后端回 413。预签名直传不受它限制。 */
export const MAX_UPLOAD_MB = 10
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
