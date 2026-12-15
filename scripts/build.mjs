import * as icons from 'lucide'
import fs from 'node:fs'
import {build} from 'esbuild'
let svg={}
for(let k of 'LibraryBig LayoutDashboard FolderClosed Files FileText Landmark History Settings Search Plus Bell ShieldCheck CloudOff ArrowUpRight BookOpen Layers Copy Check CircleHelp RefreshCw Languages X Menu ChevronRight ChevronDown LockKeyhole FileSearch BookMarked NotebookPen Upload Download Link2 SlidersHorizontal CircleDot Ellipsis FileCheck2 Clock3 AlertCircle FolderPlus ExternalLink Globe Database KeyRound'.split(' '))svg[k]='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[k].map(([t,o])=>'<'+t+' '+Object.entries(o).map(([a,b])=>a+'="'+b+'"').join(' ')+'/>').join('')+'</svg>'
let h=fs.readFileSync('src/index.html','utf8').replace('ICONS',JSON.stringify(svg))
new Function(h.split('<script>')[1].split('</script>')[0])
await build({entryPoints:['src/worker.mjs'],bundle:true,format:'esm',outfile:'dist/server/index.js',plugins:[{name:'page',setup(b){b.onLoad({filter:/html$/},()=>({contents:h,loader:'text'}))}}]})
if (fs.existsSync('.openai/hosting.json')) {
  fs.mkdirSync('dist/.openai', { recursive: true })
  fs.copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json')
}
