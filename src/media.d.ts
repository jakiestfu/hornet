declare module '*.css' {
  const css: string
  export default css
}
declare module '*.webp' {
  const url: Uint8Array<ArrayBuffer>
  export default url
}
declare module 'local-sounds' {
  const data: Uint8Array<ArrayBuffer> | null
  export default data
}
