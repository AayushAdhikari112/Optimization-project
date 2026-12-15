const test = require('node:test')
const assert = require('node:assert/strict')
const {transform, search, filePlan, archive, clock} = require('../modules/js/toolbox-helpers')

test('tool search matches words across fields and ranks exact names first',()=>{
  const a={name:'Generator',group:'Developer',hint:'Format JSON'}, b={name:'JSON'}
  assert.deepEqual(search([a,b],' JSON '),[b,a])
  assert.deepEqual(search([a,b],'json dev'),[a])
  assert.deepEqual(search([a,b],'audio'),[])
})

test('conversions support Unicode and reject invalid input',()=>{
  const text='नमस्ते 🌙 東京'
  assert.equal(transform('decode',transform('encode',text)),text)
  assert.equal(transform('minify',transform('format','{"value": 4}')),'{"value":4}')
  assert.throws(()=>transform('format','{'))
  assert.throws(()=>transform('decode','%%%'))
})

test('preview preserves extensions, groups files and rejects unsafe or ambiguous names',()=>{
  const files=['one.JPG','report.v1.pdf','.gitignore'].map(name=>new File([],name))
  assert.deepEqual(filePlan(files).map(x=>x.path),['Images/one.JPG','Documents/report.v1.pdf','Other/.gitignore'])
  assert.deepEqual(filePlan(files,'A').map(x=>x.path),['A-001.JPG','A-002.pdf','A-003'])
  for(const prefix of ['../bad','a\\b','?','']) assert.throws(()=>filePlan(files,prefix))
  assert.throws(()=>filePlan([...files,new File([],'ONE.jpg')]))
  assert.throws(()=>filePlan([{name:'huge',size:101*1024*1024}]))
})

test('stored ZIP includes correct CRC, UTF-8 paths, content and central directory',async()=>{
  const files=[new File(['123456789'],'नेपाल.txt'),new File([],'empty.jpg')]
  const zip=Buffer.from(await (await archive(filePlan(files))).arrayBuffer())
  assert.equal(zip.readUInt32LE(0),0x04034b50)
  assert.equal(zip.readUInt32LE(14),0xcbf43926)
  assert.equal(zip.readUInt16LE(6),2048)
  assert.equal(zip.toString('utf8',30,30+zip.readUInt16LE(26)+9),'Documents/नेपाल.txt123456789')
  assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50)
  assert.equal(zip.readUInt16LE(zip.length-12),2)
  const dir=zip.readUInt32LE(zip.length-6)
  assert.equal(zip.readUInt32LE(dir),0x02014b50)
  const second=dir+46+zip.readUInt16LE(dir+28)
  assert.equal(zip.readUInt32LE(zip.readUInt32LE(second+42)),0x04034b50)
  assert.equal(zip.toString('utf8',second+46,zip.length-22),'Images/empty.jpg')
})

test('timer rounds up partial seconds and clamps after expiry',()=>{
  assert.equal(clock(1500000),'25:00')
  assert.equal(clock(60001),'01:01')
  assert.equal(clock(-450),'00:00')
})
