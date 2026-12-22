'use strict'
// Cross-platform build script (macOS / Windows / Linux): bundles frontend ESM modules and copies CSS assets.
const esbuild=require('esbuild')
const fs=require('node:fs')
const {join}=require('node:path')

const root=join(__dirname,'..')

async function main() {
  const t0=Date.now()
  await Promise.all([
    esbuild.build({
      entryPoints:[join(root,'renderer.mjs')],
      bundle:true,
      minify:true,
      outfile:join(root,'web/render.js')
    }),
    esbuild.build({
      entryPoints:[join(root,'study.mjs')],
      bundle:true,
      minify:true,
      globalName:'StudyLib',
      outfile:join(root,'web/study-lib.js')
    }),
    esbuild.build({
      entryPoints:[join(root,'office-view.mjs')],
      bundle:true,
      minify:true,
      format:'esm',
      outfile:join(root,'web/office-view.js')
    })
  ])
  fs.copyFileSync(
    join(root,'node_modules/github-markdown-css/github-markdown-light.css'),
    join(root,'web/github-markdown.css')
  )
  console.log('Built web bundles in '+(Date.now()-t0)+'ms')
}

main().catch(err=>{
  console.error(err)
  process.exit(1)
})
