import {build} from 'esbuild'
import {readFileSync as read} from 'node:fs'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const css=['monitor','chart','settings'].map(name=>read(`src/${name}.css`,'utf8')).join('\n')
await build({
  entryPoints:['src/entry.jsx'],outfile:'../client.js',bundle:true,minify:true,format:'cjs',
  external:['react','react-dom'],jsx:'transform',jsxFactory:'React.createElement',inject:['./src/react.js'],
  banner:{js:`window.__ModuleLoader__.load({id:'@film6912/dsh-graph-resources',factory(require){const module={exports:{}},exports=module.exports;`},
  footer:{js:'return module.exports}})'},define:{STYLE:JSON.stringify(css)}
})
