import { defineConfig } from 'astro/config'
import mdx from '@astrojs/mdx'

export default defineConfig({
  srcDir: './site',
  publicDir: './site/public',
  outDir: './dist/site',
  integrations: [mdx()],
  compressHTML: false,
  markdown: { shikiConfig: { theme: 'github-dark' } },
})
