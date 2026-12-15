(() => {
  'use strict'
  function search(tools, query) {
    const q = query.trim().toLowerCase()
    if (!q) return tools
    const rank = t => t.name.toLowerCase() === q ? 0 : t.name.toLowerCase().startsWith(q) ? 1 : 2
    return tools.filter(t => {
      const terms = [t.name,t.group,t.hint,t.tags].join(' ').toLowerCase()
      return q.split(/\s+/).every(word => terms.includes(word))
    }).sort((a,b) => rank(a)-rank(b))
  }

  function transform(action, value) {
    if (action === 'format' || action === 'minify')
      return JSON.stringify(JSON.parse(value), null, action === 'format' ? 2 : 0)
    if (action === 'encode') {
      const bytes = new TextEncoder().encode(value)
      let str = ''
      for (let i=0;i<bytes.length;i+=8192) str += String.fromCharCode(...bytes.subarray(i,i+8192))
      return btoa(str)
    }
    if (action === 'decode') return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
      .decode(Uint8Array.from(atob(value),c=>c.charCodeAt(0)))
    throw Error('Unknown conversion')
  }

  const folders = {
    Images:'jpg jpeg webp png heic gif bmp svg avif tif tiff',
    Documents:'pdf doc docx txt csv ppt pptx xls xlsx odt md rtf',
    Videos:'mp4 mov avi mkv webm', Audio:'mp3 wav ogg flac aac m4a',
    Archives:'zip rar 7z tar gz bz2', Code:'js ts py html css cpp c java json'
  }
  function filePlan(files, prefix) {
    if (!files.length || files.length>500 || files.reduce((sum,f)=>sum+f.size,0)>100*1024*1024)
      throw Error('Choose 1–500 files totaling up to 100 MiB.')
    const used = new Set()
    return files.map((file,i) => {
      const dot = file.name.lastIndexOf('.')
      const ext = dot>0 ? file.name.slice(dot) : ''
      const folder = Object.keys(folders).find(k=>folders[k].split(' ').includes(ext.slice(1).toLowerCase())) || 'Other'
      const name = prefix === undefined ? file.name : prefix.trim()+'-'+String(i+1).padStart(3,'0')+ext
      if (/[<>:"/\\|?*\x00-\x1f]|[ .]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ||
          name.length>240 || (prefix !== undefined && !prefix.trim())) throw Error('Use a valid Windows file name.')
      const path = prefix === undefined ? folder+'/'+name : name
      if (used.has(path.toLowerCase())) throw Error('Duplicate file names. Rename the duplicates first.')
      used.add(path.toLowerCase())
      return {file,path}
    })
  }

  // Store entries without compression. The selection limits keep offsets within ZIP32.
  const crcTable = Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++) n = (n>>>1) ^ ((n&1) ? 0xedb88320 : 0)
    return n
  })
  async function archive(plan) {
    const parts=[], directory=[]
    let offset=0, length=0
    for(const {file,path} of plan) {
      const name = new TextEncoder().encode(path)
      const bytes = new Uint8Array(await file.arrayBuffer())
      let crc = 0xffffffff
      for(const byte of bytes) crc = (crc>>>8)^crcTable[(crc^byte)&255]
      const header = new DataView(new ArrayBuffer(30))
      const date = new Date(file.lastModified || Date.now())
      header.setUint32(0,0x04034b50,true)
      header.setUint16(4,20,true)
      header.setUint16(6,0x800,true)
      header.setUint16(10,(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1),true)
      header.setUint16(12,(Math.max(0,Math.min(127,date.getFullYear()-1980))<<9)|((date.getMonth()+1)<<5)|date.getDate(),true)
      header.setUint32(14,~crc,true)
      header.setUint32(18,bytes.length,true)
      header.setUint32(22,bytes.length,true)
      header.setUint16(26,name.length,true)
      parts.push(header,name,bytes)
      const entry = new DataView(new ArrayBuffer(46))
      entry.setUint32(0,0x02014b50,true)
      entry.setUint16(4,20,true)
      new Uint8Array(entry.buffer,6).set(new Uint8Array(header.buffer,4))
      entry.setUint32(42,offset,true)
      directory.push(entry,name)
      length += 46+name.length
      offset += 30+name.length+bytes.length
    }
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0,0x06054b50,true)
    end.setUint16(8,plan.length,true)
    end.setUint16(10,plan.length,true)
    end.setUint32(12,length,true)
    end.setUint32(16,offset,true)
    return new Blob([...parts,...directory,end],{type:'application/zip'})
  }

  function clock(ms) {
    const s = Math.max(0,Math.ceil(ms/1000))
    return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')
  }
  const api = {search,transform,filePlan,archive,clock}
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else window.toolboxHelpers = api
})()
