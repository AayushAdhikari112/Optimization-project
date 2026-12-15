'use strict'
function frameReport(text) {
  const rows=text.trim().split(/\r?\n/)
  const cells=line=>line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.trim().replace(/^"|"$/g,''))
  const header=cells(rows.shift())
  const index=header.findIndex(k=>/^(MsBetweenPresents|FrameTime|CPUFrameTime)$/i.test(k))
  if(index<0) throw Error('Expected a PresentMon CSV with MsBetweenPresents or FrameTime in milliseconds.')
  const pid=header.indexOf('ProcessID'), chain=header.indexOf('SwapChainAddress')
  const groups=new Map()
  for (const row of rows) {
    const data=cells(row), value=Number(data[index])
    if(!Number.isFinite(value)||value<=0) continue
    const key=[data[pid],data[chain]].filter(Boolean).join(' / ') || 'Single stream'
    if(!groups.has(key)) groups.set(key,[])
    groups.get(key).push(value)
  }
  const [stream,frames]=[...groups].sort((a,b)=>b[1].length-a[1].length)[0]||[]
  if(!frames?.length) throw Error('No valid frames in this capture.')
  const sorted=[...frames].sort((a,b)=>b-a)
  const fps=values=>+(1000*values.length/values.reduce((a,b)=>a+b,0)).toFixed(1)
  const percentile=f=>sorted[sorted.length-Math.ceil(sorted.length*f)]
  const threshold=Math.max(33.33,2*percentile(.5))
  return {stream,frames,fps:fps(frames),p95:percentile(.95),p99:percentile(.99),
    slow:frames.filter(v=>v>threshold).length,threshold:+threshold.toFixed(2),
    low:frames.length>=100 ? fps(sorted.slice(0,Math.ceil(frames.length/100))) : null,
    tail:frames.length>=1000 ? fps(sorted.slice(0,Math.ceil(frames.length/1000))) : null}
}

function summarize(samples) {
  const result={}
  for(const field of ['cpu','ramPct','gpuLoad','freeGB','procCount']) {
    const values=samples.map(s=>s[field]).filter(Number.isFinite)
    result[field]=values.length ? +(values.reduce((a,b)=>a+b,0)/values.length).toFixed(2) : null
  }
  return result
}
function trialSummary(samples) {
  const summary={},spread={}
  for(const field of ['cpu','ramPct','gpuLoad','freeGB','procCount']) {
    const v=samples.map(s=>s[field]).filter(Number.isFinite).sort((a,b)=>a-b)
    const median=a=>a.length?(a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2:null
    const center=median(v)
    summary[field]=center
    spread[field]=median(v.map(n=>Math.abs(n-center)).sort((a,b)=>a-b))
  }
  return {...summary,spread,count:samples.length}
}
if(typeof module!=='undefined') module.exports={frameReport,summarize,trialSummary}
