// Vite is the production builder. For air-gapped previews with only the cached
// runtime packages available, emit static ES modules using the local tsc instead.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let vite
try { vite = import.meta.resolve('vite') } catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
}
if (vite) await (await import(vite)).build()
else {
  console.warn('Vite not installed. Building offline static preview with TypeScript and local package distributions.')
  const read = file => fs.readFileSync(file, 'utf8')
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  const root = name => path.dirname(require.resolve(name))
  const dist = 'dist/compiled/web/src'
  execFileSync(process.execPath, [path.join(root('typescript/package.json'),'bin/tsc'), '--noEmit', 'false', '--rootDir', '..', '--outDir', 'dist/compiled'], {stdio:'inherit'})
  // Wrap React's production CommonJS distributions in a single local ES module.
  const vendor = ['react', 'scheduler', 'react-dom', 'react-dom-client', 'react-jsx-runtime'].map(name => {
    const pkg = name.replace(/-client$|-jsx-runtime$/, '')
    const source = read(path.join(root(pkg), `cjs/${name}.production.js`))
    return `(function(exports,require){${source}\n})(libs['${name}']={},name=>libs[name]);`
  })
  write('dist/react.js', `const libs={};\n${vendor.join('\n')}
export const { useState, useRef, useEffect } = libs.react;
export const { createRoot } = libs['react-dom-client'];
export const { jsx, jsxs, Fragment } = libs['react-jsx-runtime'];`)
  write('dist/ethers.js', read(path.join(root('ethers'), '../dist/ethers.min.js')))
  for(const [pkg,file] of [['curves','bn254'],['hashes','sha2']]) {
    const dir = path.join(root(`@noble/${pkg}/${file}`),'esm')
    for(const name of fs.readdirSync(dir,{recursive:true}).filter(n=>n.endsWith('.js'))) {
      const target = `dist/${pkg}/${name}`
      const rel = path.relative(path.dirname(target),'dist/hashes').replaceAll('\\','/') || '.'
      write(target, read(path.join(dir,name)).replace(/@noble\/hashes\/([\w.-]+)(?=['"])/g,(_,f)=>`${rel}/${f.replace(/\.js$/,'')}.js`))
    }
  }
  write('dist/preset.js','export default '+read('../presets/stockveil.json'))
  write('dist/veil.svg', read('veil.svg'))
  write('dist/logo.js', `export default new URL('./veil.svg', import.meta.url).href`)
  for (const name of fs.readdirSync(dist,{recursive:true}).filter(n=>n.endsWith('.js'))) {
    const file = path.join(dist,name)
    const rel = path.relative(path.dirname(file),'dist').replaceAll('\\','/')
    write(file,read(file).replace(/^import '.+\.css';/gm,'').replace('proof.worker.ts','proof.worker.js')
      .replace(/from ['"]([^'"]+)['"]/g,(_,id)=>{
        const entry = id.startsWith('react') ? 'react' : id === 'ethers' ? 'ethers' : id.endsWith('.svg') ? 'logo' :
          id.endsWith('.json') ? 'preset' : id === '@noble/curves/bn254' ? 'curves/bn254' : null
        return `from '${entry ? rel+'/'+entry : id}.js'`
      }))
  }
  for(const name of ['tokens','base','app']) write(`dist/${name}.css`,read(`src/styles/${name}.css`))
  write('dist/index.html',read('index.html').replace('./src/main.tsx','./compiled/web/src/main.js')
    .replace('</head>', '<link rel="stylesheet" href="./base.css"><link rel="stylesheet" href="./app.css"></head>'))
  console.log('Offline preview written to web/dist')
}

