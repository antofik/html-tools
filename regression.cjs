// Run with Node and playwright-core, using an installed Edge browser.
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const {pathToFileURL} = require('node:url')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
let failed = 0

async function run(browser, name, test) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  try {
    const source = path.join(__dirname, name + '.html')
    if (process.argv.includes('--web')) {
      const html = fs.readFileSync(source, 'utf8').replaceAll('localStorage', 'sessionStorage')
      await page.route('**/*', route => route.fulfill({contentType:'text/html', body:html}))
      await page.goto('https://tools.invalid/' + name + '/')
    } else await page.goto(pathToFileURL(source).href)
    const cases = await page.evaluate(test)
    for (const [label, passed] of Object.entries(cases)) {
      if (!passed) { console.error(name, label); failed++ }
    }
    if (name === 'diff_viewer') { await verifyDiffControls(page); await verifyLargeDiff(page) }
    if (name === 'json_formatter') await verifyLargeFormatter(page)
    if (name === 'log_viewer') await verifyLargeLogs(page)
    if (name === 'timestamp_converter') await verifyLargeTimestamps(page)
    if (name === 'base64_tool') await verifyBase64Files(page)
    if (name === 'jwt_inspector') await verifyJwtFiles(page)
    const restore = {
      timestamp_converter: ['#input','{"id":9007199254740993,"ts":1700000000123}'],
      base64_tool: ['#left','\uFEFFHello'],
      jwt_inspector: ['#tokenInput','incomplete']
    }[name]
    if (restore) {
      await page.fill(restore[0],restore[1])
      await page.waitForTimeout(500)
      await page.reload()
      assert.equal(await page.inputValue(restore[0]),name==='jwt_inspector'?'':restore[1])
    }
    assert.deepEqual(errors, [])
    console.log(name, Object.values(cases).filter(Boolean).length + '/' + Object.keys(cases).length)
  } catch(e) { console.error(name, e.message.slice(0,200)); failed++ }
  finally { await page.context().close() }
}

async function verifyDiffControls(page) {
  const lines = Array.from({length:2000}, (_,i)=>'line '+i)
  const file = (name,rows)=>({name,mimeType:'text/plain',buffer:Buffer.from(rows.join('\n'))})
  const after = lines.slice()
  after[120] = 'first change'
  after[1700] = 'second change'
  await page.selectOption('#compareMode','text')
  await page.setInputFiles('#openFilesInput',[file('left.txt',lines),file('right.txt',after)])
  await page.waitForFunction(()=>state.diffData?.stats.same===1998)
  const rail = await page.locator('#overviewRail').boundingBox()
  await page.mouse.click(rail.x+rail.width/2,rail.y+rail.height*1700/lines.length)
  assert.match(await page.innerText('.current-change'),/second change/)
  await page.keyboard.press('Shift+F7')
  assert.match(await page.innerText('.current-change'),/first change/)
  await page.setViewportSize({width:390,height:844})
  await page.keyboard.press('F7')
  await page.waitForFunction(()=>{
    const rect=document.querySelector('.current-change')?.getBoundingClientRect()
    return rect && rect.top>0 && rect.bottom<innerHeight
  })
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
  await page.waitForFunction(()=>document.querySelector('[data-index="1999"]')?.innerText.includes('line 1999'))
}

async function verifyLargeDiff(page) {
  const cases = await page.evaluate(async () => {
    const results = {}
    async function compare(mode, a, b) {
      clearAll()
      els.compareMode.value = mode
      await loadFilePair({file:new File([a],'a')}, {file:new File([b],'b')})
      if (!state.diffData?.large) throw Error(els.resultBody.innerText.slice(0,120))
      return state.diffData.stats
    }
    const pad = 'x'.repeat(1024)
    const many = Array.from({length:8500},(_,i)=>i+' '+pad).join('\n')
    const stats = await compare('text', many, 'added\n'+many+'!')
    results.insert = stats.same===8499 && stats.added===1 && stats.changed===1 && !els.leftText.value
    results.bounded = state.diffData.rows.length<=500 && nav.items.length<=500
    results.mobile = document.documentElement.scrollWidth===innerWidth
    async function nextPage(action) {
      const done = new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Page timeout '+action+' on '+state.diffData?.page)),3000)
        largeWorker.addEventListener('message',()=>{clearTimeout(timer);resolve()},{once:true})
      })
      action()
      await done
    }
    await nextPage(()=>stepChange(-1))
    results.jump = state.diffData.page===state.diffData.pages-1 && els.changeIndex.textContent==='2 / 2'
    await nextPage(()=>els.toggleSameBtn.click())
    results.filtered = state.diffData.rows.length===2 && els.changeIndex.textContent==='2 / 2'
    stepChange(-1)
    setViewMode('unified')
    results.unified = els.changeIndex.textContent==='1 / 2'
    await nextPage(()=>els.toggleSameBtn.click())
    await nextPage(()=>document.getElementById('pageForward').click())
    results.pager = state.diffData.page===1 && state.diffData.start===250
    const report = new Promise(resolve=>largeWorker.addEventListener('message',e=>resolve(e.data.report),{once:true}))
    els.downloadBtn.click()
    const html = await (await report).text()
    results.report = html.startsWith('<!DOCTYPE html>') && html.includes('+ added') && html.includes('8499 '+pad+'!') && html.includes('4200 '+pad)
    const task = computeDiff()
    cancelComparison()
    await task
    results.abort = !state.diffData && !largeWorker && els.downloadBtn.disabled
    const base = '2026-01-02 01:02:03 INFO [t] '+pad+'\n'
    results.log = !(await compare('log',base.repeat(8200),base.replace('01:','02:').repeat(8200))).changed
    const csv = ('"a\nb","'+pad+'"\n').repeat(8200)
    results.csv = (await compare('csv','a,b\n'+csv,'a,b\n'+csv+'x,y')).added===1
    const env = ('K='+pad+'\n').repeat(8200)
    results.env = (await compare('env','A=1\n'+env,env+'A=2\n')).changed===1
    const json = ('{"id":9007199254740993,"text":"'+pad+'"},').repeat(8200)
    const j = await compare('json','['+json+'1]', '[ '+json.replaceAll('0993','0992')+'1 ]')
    results.json = j.same===8201 && j.changed===8200
    const yaml = ('- id: 12\n  text: '+pad+'\n').repeat(8200)
    results.yaml = (await compare('yaml', yaml, yaml.replace('id: 12','id: 15'))).changed===1
    const nested = 'items:\n'+('  - id: 12\n    text: '+pad+'\n').repeat(8200)
    results.nested = (await compare('yaml',nested,nested.replace('id: 12','id: 10'))).changed===1
    const docs = ('---\na: &x [1, 2]\nb: *x\n# '+pad.repeat(40)+'\n').repeat(220)
    results.documents = (await compare('yaml',docs,docs.replace('[1, 2]','[1, 3]'))).changed===2
    const long='Q'.repeat(8500000)
    results.preview = (await compare('text',long+'a',long+'b')).changed===1 && state.diffData.rows[0].rightText.endsWith('b')
    results.jsonOrder = (await compare('json','{"a":1,"b":"'+long+'"}','{"b":"'+long+'","a":1}')).same===2
    const invalid = new File(['{"a":1,"a":"'+long+'"}'],'bad')
    await loadFilePair({file:invalid},{file:invalid})
    results.duplicate = !state.diffData && els.resultBody.innerText.includes('Duplicate JSON key')
    clearAll()
    results.release = !largeWorker && !diskSources.left && !diskSources.right && pager.hidden
    return results
  })
  for (const [label, passed] of Object.entries(cases)) assert.ok(passed, 'large '+label)
  console.log('large files',Object.keys(cases).length)
}

// Opt in with --benchmark. Only two generated files are on disk at a time.
async function benchmarkDiff(browser) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'diff-viewer-'))
  const files = ['left.txt','right.txt'].map(name=>path.join(dir,name))
  const pad = 'abc def '.repeat(11)
  const formats = {
    text:['','text line #12345678 '+pad+'\n',''],
    log:['','2026-03-15 01:23:45 INFO [task] #12345678 '+pad+'\n',''],
    csv:['id,text\n','12345678,"'+pad+'"\n',''],
    env:['','KEY12345678='+pad+'\n',''],
    json:['[','{"id":12345678,"text":"'+pad+'"},','null]'],
    yaml:['','- id: 12345678\n  text: '+pad+'\n','']
  }
  try {
    for (const mib of [50,100,150]) for (const [mode,[start,row,end]] of Object.entries(formats)) {
      const count = Math.floor(mib*1048576/row.length)
      const edits = [Math.floor(count*.3),count-3]
      for (const file of files) fs.writeFileSync(file,start)
      for (let i=0;i<count;i+=10000) {
        const n = Math.min(10000,count-i)
        const chunk = Buffer.from(Array.from({length:n},(_,j)=>row.replace('12345678',String(10000000+i+j))).join(''))
        fs.appendFileSync(files[0],chunk)
        for (const edit of edits) if (edit>=i && edit<i+n) chunk[(edit-i)*row.length+row.indexOf('12345678')]=57
        fs.appendFileSync(files[1],chunk)
      }
      for (const file of files) fs.appendFileSync(file,end)
      const page = await browser.newPage()
      try {
        await page.goto(pathToFileURL(path.join(__dirname,'diff_viewer.html')).href)
        await page.evaluate(m=>{els.compareMode.value=m},mode)
        const begin = Date.now()
        await page.setInputFiles('#openFilesInput',files)
        await page.waitForFunction(()=>state.diffData || document.querySelector('.error-box'),null,{timeout:180000})
        const elapsed = Date.now()-begin
        const stats = await page.evaluate(()=>state.diffData?.stats)
        assert.ok(stats,await page.innerText('#resultBody').then(s=>s.slice(0,120)))
        assert.equal(stats.changed,mode==='env' ? 0 : 2)
        assert.equal(stats.added,mode==='env' ? 2 : 0)
        assert.equal(stats.removed,stats.added)
        await page.keyboard.press('Shift+F7')
        await page.waitForSelector('.current-change')
        console.log(mode,mib+' MiB per file',elapsed+' ms',stats)
      } finally { await page.context().close() }
    }
  } finally {
    for (const file of files) if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function verifyLargeFormatter(page) {
  const cases = await page.evaluate(async () => {
    const ok = {}
    const data = '{"name":"привет 👍","z":9007199254740993,"3":-0,"1":1.2300e+42,"small":[null,"\\\""]}'
    const block = new Blob([(data+',').repeat(12000)])
    const file = new File(['[',...Array(8).fill(block),'{"end":"последняя запись"}]'],'big.json')
    await loadFile(file)
    const result = large?.result
    if (!result) throw Error(els.status.innerText)
    ok.bounded = els.editor.readOnly && els.editor.value.length<=65536 && els.treeRoot.childElementCount<=200
    ok.order = els.editor.value.includes('"z": 9007199254740993,\n    "3": -0,\n    "1": 1.2300e+42')
    ok.inline = els.editor.value.includes('[ null, "\\\"" ]')
    ok.download = (await result.blob.slice(-100).text()).endsWith('"последняя запись"\n  }\n]')
    ok.unicode = (await result.blob.slice(0,120).text()).includes('привет 👍')
    ok.hidden = !els.downloadBtn.disabled
    els.toggleTreeBtn.click()
    ok.hidden &&= !els.downloadBtn.disabled && els.expandBtn.disabled
    els.toggleTreeBtn.click()
    ok.hidden &&= !els.expandBtn.disabled && large.result===result
    collapseAll()
    ok.collapse = els.treeRoot.childElementCount===1
    expandAll()
    ok.expand = els.treeRoot.childElementCount>1
    await showLargePage(result.starts.length-1)
    ok.last = els.editor.value.includes('последняя запись')
    await showLargePage(0)
    document.getElementById('findText').value='последняя запись'
    await searchLarge()
    ok.find = els.editor.value.slice(els.editor.selectionStart,els.editor.selectionEnd)==='последняя запись'
    findText.value='привет 👍'
    await searchLarge()
    const first = els.editor.selectionStart
    await searchLarge()
    ok.next = large.page===0 && els.editor.selectionStart>first
    saveStateNow()
    ok.noSave = !JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}').text
    const blockSize = 2*1024*1024
    const edge = ['[']
    for (const [token,chars] of [['"🤍"',3],['"\\u042F"',4],['1.234e-50',7],['true',2]]) {
      edge.push(' '.repeat(blockSize-new Blob(edge).size%blockSize-chars)+token+',')
    }
    edge.push('null]')
    await loadFile(new File(edge,'edges.json'))
    ok.edges = (await large.result.blob.text())==='[ "🤍", "\\u042F", 1.234e-50, true, null ]'
    const huge = '"'+'x'.repeat(65534)+'🦊'+'y'.repeat(9*1024*1024)+'END"'
    await loadFile(new File([huge],'single.json'))
    ok.long = (await large.result.blob.text())===huge && large.result.lineCount===1
    findText.value='x🦊y'
    await searchLarge()
    ok.crossPage = els.editor.value.slice(els.editor.selectionStart,els.editor.selectionEnd)==='x🦊y'
    await loadFile(new File([block,block,block,block,block,block,block,block],'trailing.json'))
    ok.trailing = !large.result && els.downloadBtn.disabled
    const invalid = new File(['{"a":1,"\\u0061":2}',block,block,block,block,block,block,block,block], 'bad.json')
    await loadFile(invalid)
    ok.duplicate = fileStage.textContent.includes('Повторяющийся') && els.downloadBtn.disabled && !saveOriginal.hidden
    const task = loadFile(file)
    document.getElementById('stopLarge').click()
    await task
    ok.cancel = !state.processing.active && els.downloadBtn.disabled
    const old = loadFile(file)
    clearAll()
    await old
    ok.clear = !large && !els.editor.readOnly && !els.editor.value && !state.processing.active
    return ok
  })
  for (const [label, passed] of Object.entries(cases)) assert.ok(passed, 'large formatter '+label)
  console.log('large formatter',Object.keys(cases).length)
}

// Optional disk and browser benchmark. Generate one fixture at a time.
async function benchmarkJson(browser) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'json-formatter-'))
  const file = path.join(dir,'records.json')
  try {
    for (const mib of [50,100,150]) {
      const row = '{"id":9007199254740993,"name":"'+ 'abc def '.repeat(9)+'","tags":[1,2],"active":true},'
      const count = Math.floor(mib*1048576/row.length)
      fs.writeFileSync(file,'[')
      for (let i=0;i<count;i+=8192) fs.appendFileSync(file,row.repeat(Math.min(8192,count-i)))
      fs.appendFileSync(file,'{"marker":"last record"}]')
      const page = await browser.newPage()
      try {
        await page.goto(pathToFileURL(path.join(__dirname,'json_formatter.html')).href)
        const begin = Date.now()
        await page.setInputFiles('#fileInput',file)
        await page.waitForFunction(()=>large && !state.processing.active,null,{timeout:180000})
        const elapsed = Date.now()-begin
        const result = await page.evaluate(async()=>{
          if (!large?.result) throw Error(fileStage.textContent)
          const {lineCount,starts,blob} = large.result
          const t = performance.now()
          await showLargePage(starts.length-1)
          const last = performance.now()-t
          await showLargePage(0)
          findText.value = 'last record'
          const start = performance.now()
          await searchLarge()
          return {lineCount,bytes:blob.size,pages:starts.length,last:Math.round(last),search:Math.round(performance.now()-start),
            found:els.editor.value.slice(els.editor.selectionStart,els.editor.selectionEnd)}
        })
        assert.equal(result.lineCount,6*count+5)
        assert.equal(result.found,'last record')
        console.log('JSON',mib+' MiB',elapsed+' ms',result)
      } finally { await page.context().close() }
    }
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function verifyLargeLogs(page) {
  const cases=await page.evaluate(async()=>{
    const ok={}
    const line='2026-03-15 01:23:45 INFO [task] '+ 'sample '.repeat(11)+'\r\n'
    const block=new Blob([line.repeat(10000)])
    const file=new File([...Array(8).fill(block),'ERROR bad\r\njava.lang.RuntimeException: Привет\r\n    at app.Test.run(Test.java:100)\r\nWARN last'],'big.log')
    clearAll()
    await loadFile(file)
    ok.open = visibleCount()===80002 && !state.rawText && els.logTextView.childElementCount<500
    ok.stats = els.warnCount.textContent==='Warn: 1' && els.errorCount.textContent==='Error: 1'
    state.includePatternsText='ПРИВЕТ'
    await applyFilters()
    ok.trace = visibleCount()===1 && !!els.logTextView.querySelector('.stacktrace-btn')
    const blob = await filteredBlob()
    ok.export = (await blob.text())==='ERROR bad\njava.lang.RuntimeException: Привет\n    at app.Test.run(Test.java:100)'
    state.includePatternsText='^warn'
    state.regexSearch=true
    await applyFilters()
    ok.regex = visibleCount()===1 && els.logTextView.innerText.includes('WARN last')
    state.excludePatternsText='last'
    await applyFilters()
    ok.exclude = !visibleCount() && els.downloadBtn.disabled
    state.excludePatternsText=''
    state.includePatternsText='['
    await applyFilters()
    ok.invalid = !visibleCount() && els.status.classList.contains('error')
    state.regexSearch=false
    state.includePatternsText=''
    state.levelEnabled.INFO=false
    await applyFilters()
    ok.levels = visibleCount()===2 && !els.downloadBtn.disabled
    state.levelEnabled.INFO=true
    const slow=applyFilters()
    state.includePatternsText='WARN last'
    await Promise.all([slow,applyFilters()])
    ok.latest=visibleCount()===1 && els.logTextView.innerText.includes('WARN last')
    state.includePatternsText=''
    const long = new File(['INFO ', 'x'.repeat(8500000),'long end'],'long.log')
    await loadFile(long)
    ok.clip=!!els.logTextView.querySelector('.clip-btn') && els.logTextView.innerText.length<5000
    await indexedDetail(0)
    ok.longDetail=els.multilineModalBody.innerText.length===65536 && !detailNext.disabled
    closeMultilineModal()
    const cancel=loadFile(file)
    cancelBtn.click()
    await cancel
    ok.cancel=!indexed && !visibleCount() && !state.parsing
    await parseCurrentText()
    ok.retry=visibleCount()===80002
    const pending=loadFile(file)
    clearAll()
    await pending
    ok.clear=!state.parsing && !visibleCount() && !indexed
    return ok
  })
  for (const [label, passed] of Object.entries(cases)) assert.ok(passed, 'large logs '+label)
  console.log('large logs',Object.keys(cases).length)
}

// Opt in with --benchmark-log. Each run starts in a fresh browser context.
function writeLogFixture(file,mib) {
  const block = []
  for (let i=0;i<1000;i++) {
    const level = i%100===0 ? 'ERROR' : i%10===0 ? 'WARN' : 'INFO'
    block.push('2026-12-01 08:15:00.123 '+level+' 123 --- [http-7] app.RequestService : requestId=abc-'+i+' GET /api/orders/check status=200 elapsed=240ms')
    if (level==='ERROR') block.push('java.lang.RuntimeException: request failed','    at app.Service.retry(Service.java:42)')
  }
  const bytes = Buffer.from(block.join('\n')+'\n')
  const count = Math.floor(mib*1048576/bytes.length)
  fs.writeFileSync(file,'')
  for (let i=0;i<count;i++) fs.appendFileSync(file,bytes)
  fs.appendFileSync(file,'INFO last record')
  return count
}
async function timeLog(page,file,count) {
  const begin = Date.now()
  await page.setInputFiles('#fileInput',file)
  await page.waitForFunction(()=>!state.parsing && (visibleCount() || els.status.classList.contains('error')),null,{timeout:120000})
  const open = Date.now()-begin
  const metrics = await page.evaluate(async()=>{
    const result={entries:visibleCount()}
    async function run(label) {
      const t=performance.now()
      await applyFilters()
      result[label]=Math.round(performance.now()-t)
      result[label+'Count']=visibleCount()
    }
    state.includePatternsText='Service.retry'
    await run('literal')
    state.regexSearch=true
    state.includePatternsText='requestId=abc-99[0-9]\\b'
    await run('regex')
    state.includePatternsText=''
    state.regexSearch=false
    await run('reset')
    state.levelEnabled.INFO=false
    await run('level')
    return result
  })
  assert.equal(metrics.entries,count*1000+1)
  assert.equal(metrics.literalCount,count*10)
  assert.equal(metrics.regexCount,count*10)
  assert.equal(metrics.resetCount,metrics.entries)
  assert.equal(metrics.levelCount,count*100)
  return {open,...metrics}
}
async function benchmarkLog(browser) {
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'log-viewer-'))
  const file=path.join(dir,'sample.log')
  try {
    for (const mib of [50,100,150]) {
      const count=writeLogFixture(file,mib)
      const page=await browser.newPage()
      try {
        await page.goto(pathToFileURL(path.join(__dirname,'log_viewer.html')).href)
        console.log('Log',mib+' MiB',await timeLog(page,file,count))
      } finally { await page.context().close() }
    }
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function verifyLargeTimestamps(page) {
  const cases=await page.evaluate(async()=>{
    const ok={}
    const line='{"at":1700000000123,"1700000000":"keep","id":9007199254740993,"note":"a \\"b\\" 1700000000.25"},\n'
    const block=new Blob([line.repeat(10000)])
    const file=new File(['[',...Array(10).fill(block),'null]'],'data.json')
    await openSource(file,'left')
    ok.count=els.matchCount.textContent==='200000' && els.secondsCount.textContent==='100000' && els.millisCount.textContent==='100000'
    ok.bounded=els.summaryTable.rows.length===100 && els.input.readOnly && els.output.value.length<70000
    ok.json=els.jsonModeValue.textContent==='Yes' && els.summaryTable.innerText.includes('$[0]["at"]')
    ok.exact=els.output.value.includes('"1700000000":"keep","id":9007199254740993') && els.output.value.includes('20.250Z`')
    await showPage(large.pages-1)
    ok.last=els.summaryTable.innerText.includes('$[99999]["note"]') && els.output.value.endsWith('null]')
    const head=await large.output.slice(0,200).text()
    ok.download=head.startsWith('[{"at":"`2023-11-14T22:13:20.123Z`"')
    const stamp='`2024-02-29T00:00:00.001Z`'
    const iso=new File(['{"a":"'+stamp+'","b":"`2024-02-31T12:00:00Z`","note":"','z'.repeat(8500000),'"}'],'iso.json')
    await openSource(iso,'right')
    ok.reverse=els.input.value.startsWith('{"a":1709164800001,"b":"`2024-02-31T12:00:00Z`"') && els.matchCount.textContent==='1'
    const mixed=new File(['{"1700000000":1700000000123}', ' '.repeat(8500000),' not JSON'],'mixed.txt')
    await openSource(mixed,'left')
    ok.fallback=els.jsonModeValue.textContent==='No' && els.matchCount.textContent==='2'
    const pending=openSource(file,'left')
    clearAll()
    await pending
    ok.clear=!large && !els.input.value && !els.output.value && !els.input.readOnly
    return ok
  })
  for (const [label, passed] of Object.entries(cases)) assert.ok(passed, 'large timestamps '+label)
  console.log('large timestamps',Object.keys(cases).length)
}

// Large timestamps: disk input through conversion and two animation frames.
// The result is checked against an independent generator for each format.
async function benchmarkTime(browser) {
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'timestamp-bench-'))
  const file=path.join(dir,'sample.txt')
  try {
    for (const mode of ['text','json','reverse']) {
      const json=mode==='json', reverse=mode==='reverse'
      const source=[],output=[]
      for(let i=0;i<1024;i++){
        const unix=i%2 ? 1700000000+i : 1700000000123+i
        const iso='`'+new Date(i%2 ? unix*1000 : unix).toISOString()+'`'
        const prefix=json ? '{"time":' : 'event='
        const middle=json ? ',"note":"' : ' status=OK message='
        const end=json ? '"},\n' : '\n'
        const val=reverse ? iso : String(unix)
        const note='sample data '.repeat(24).slice(0,256-prefix.length-val.length-middle.length-end.length)
        source.push(prefix+val+middle+note+end)
        output.push(prefix+(reverse?unix:json?JSON.stringify(iso):iso)+middle+note+end)
      }
      const block=Buffer.from(source.join('')), expected=Buffer.from(output.join(''))
      for (const mib of [50,100,150]) {
        const repeats=4*mib
        fs.writeFileSync(file,json?'[':'')
        for(let i=0;i<repeats;i++) fs.appendFileSync(file,block)
        if(json) fs.appendFileSync(file,'null]')
        const page=await browser.newPage()
        try {
          await page.goto(pathToFileURL(path.join(__dirname,'timestamp_converter.html')).href)
          await page.evaluate(side=>{sourceFile.dataset.side=side},reverse?'right':'left')
          const start=Date.now()
          await page.setInputFiles('#sourceFile',file)
          await page.waitForFunction(()=>large?.output && large.page===0,null,{timeout:120000})
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
          const elapsed=Date.now()-start
          assert.equal(await page.innerText('#matchCount'),String(mib*4096))
          const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
          const streamed=fs.createReadStream(await dl.path(),{start:json?1:0,end:(json?1:0)+expected.length*repeats-1,highWaterMark:expected.length})
          let checked=0
          for await (const chunk of streamed) { assert.ok(chunk.equals(expected));checked++ }
          assert.equal(checked,repeats)
          assert.equal(fs.statSync(await dl.path()).size,expected.length*repeats+(json?6:0))
          console.log('Timestamp',mode,mib+' MiB',elapsed+' ms')
        } finally { await page.context().close() }
      }
    }
  } finally {
    if(fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function verifyBase64Files(page) {
  const cases=await page.evaluate(async()=>{
    const ok={}
    clearAll()
    changeEncoding({alphabet:'std',padding:true})
    const size=6*1024*1024
    const text='x'.repeat(size-1)+'😃\r\nПривет\uFEFF'
    const file=new File([text],'sample.txt')
    await openSource(file,'left')
    ok.bounded=els.left.readOnly && els.left.value.length<20000 && els.right.value.length<20000
    ok.utf8=!job.binary && await job.result.text()===encodeText(text)
    await showPage(job.pages-1)
    ok.last=els.left.value.endsWith('Привет\uFEFF') && els.right.value.endsWith((await job.result.slice(-8).text()))
    const raw=new Uint8Array([0,255,254,1,2,250,255])
    await openSource(new File([raw],'sample.bin'),'left')
    ok.binary=job.binary && (await job.result.text())==='AP/+AQL6/w=='
    await changeEncoding({alphabet:'url',padding:false})
    ok.url=await job.result.text()==='AP_-AQL6_w'
    await openSource(new File(['AP_-\r\n AQL6_w'],'mixed.b64'),'right')
    ok.roundtrip=job.binary && new Uint8Array(await job.result.arrayBuffer()).join()===raw.join()
    await changeEncoding({alphabet:'std',padding:true})
    ok.reencode=await job.result.text()==='AP/+AQL6/w=='
    const pad='YWFh'.repeat(2097151)
    await openSource(new File([pad,' YQ=','= \n'],'padding.txt'),'right')
    ok.padded=job.result.size===size-2 && await job.result.slice(-1).text()==='a'
    await openSource(new File([pad,'YQ==','YQ=='],'bad.txt'),'right')
    ok.interior=!state.valid && !job.result && download.disabled && !els.left.value
    await openSource(new File(['\uFEFFYQ=='],'bom.b64'),'right')
    ok.bom=await job.result.text()==='a'
    await openSource(new File(['\uFEFFa'],'text.txt'),'left')
    ok.keepBOM=await job.result.text()==='77u/YQ=='
    const first=openSource(file,'left')
    await openSource(new File(['hello'],'next.txt'),'left')
    await first
    ok.latest=els.right.value==='aGVsbG8='
    saveStateNow()
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}')
    ok.storage=!saved.left && !saved.right
    const pending=openSource(file,'left')
    cancelBtn.click()
    await pending
    ok.cancel=!job && !els.left.readOnly && download.disabled
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',pad+'YQ==')
    const paste=new ClipboardEvent('paste',{clipboardData,cancelable:true})
    els.right.dispatchEvent(paste)
    const pasted=job
    await pasted?.done
    ok.paste=paste.defaultPrevented && pasted?.result?.size===size-2 && els.right.value.length<20000
    await openSource(new Blob(['/w==']),'right',{textOnly:true})
    ok.invalidText=!job.result && !state.valid && download.disabled
    await openSource(new File(['YQ!@'],'invalid.b64'),'right')
    ok.invalidAlphabet=!job.result && !state.valid && download.disabled
    await openSource(new File([],'empty.bin'),'left')
    ok.empty=state.valid && job.result.size===0 && !download.disabled
    await openSource(new File(['AP/+AQL6_w'],'mixed.b64'),'right')
    ok.mixed=new Uint8Array(await job.result.arrayBuffer()).join()===raw.join()
    clearAll()
    return ok
  })
  for (const [label, passed] of Object.entries(cases)) assert.ok(passed, 'base64 files '+label)
  console.log('base64 files',Object.keys(cases).length)
}

async function benchmarkBase64(browser) {
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'base64-tool-'))
  const file=path.join(dir,'sample.txt')
  const row=('id=7342 user=student status=active message=hello world! ').repeat(20).slice(0,1023)+'\n'
  const block=Buffer.from(row.repeat(1024))
  const triple=Buffer.concat([block,block,block])
  const decoded=block.subarray(0,786432)
  const encoded=Buffer.from(decoded.toString('base64'))
  try {
    for (const side of ['left','right']) for (const mib of [50,100,150]) {
      const encode=side==='left'
      fs.writeFileSync(file,'')
      for (let n=0;n<mib;n++) fs.appendFileSync(file,encode ? block : encoded)
      const page=await browser.newPage()
      try {
        await page.goto(pathToFileURL(path.join(__dirname,'base64_tool.html')).href)
        await page.evaluate(side=>fileInput.dataset.side=side,side)
        const start=Date.now()
        await page.setInputFiles('#fileInput',file)
        await page.waitForFunction(()=>job && !job.worker && (job.page===0 || !job.result),null,{timeout:120000})
        const ms=Date.now()-start
        assert.ok(await page.evaluate(()=>state.valid && !!job.result))
        const [download]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
        const fd=fs.openSync(await download.path(),'r')
        try {
          // Three MiB align with complete Base64 groups. Only the tail needs padding.
          let total=0
          for (let left=mib;left>0;left-=encode ? 3 : 1) {
            const expected=encode ? Buffer.from(triple.subarray(0,left*block.length).toString('base64')) : decoded
            const actual=Buffer.alloc(expected.length)
            assert.equal(fs.readSync(fd,actual,0,actual.length,null),actual.length)
            assert.ok(actual.equals(expected),'Base64 download mismatch at block offset '+total)
            total+=actual.length
          }
          assert.equal(fs.fstatSync(fd).size,total)
          console.log('Base64',encode ? 'encode' : 'decode',mib,'MiB',ms,'ms',total,'bytes verified')
        } finally { fs.closeSync(fd) }
      } finally { await page.close() }
    }
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function verifyJwtFiles(page) {
  const cases=await page.evaluate(async()=>{
    const ok={}
    const header=base64UrlEncodeText(JSON.stringify({alg:'test',typ:'JWT'}))
    const make=payload=>header+'.'+base64UrlEncodeText(payload)+'.'
    const open=token=>inspection.open(new File([token],'sample.jwt'))
    const rejected=()=>els.copyBtn.disabled && !els.payloadEditor.value && !inspection.token &&
      els.algValue.textContent==='n/a' && els.summaryStatus.classList.contains('error')
    const prefix='{"text":"'
    const block=3*1024*1024
    const text=prefix+'x'.repeat(block-prefix.length-1)+'😃","list":[[],{},false,true,null,-1.23e-4,{"exp":1}],"\\u0065xp":1893456000}'
    const token=make(text)
    await open('\uFEFF '+token+'\r\n')
    ok.bounded=els.tokenInput.readOnly && els.payloadEditor.value.length<20000 &&
      els.tokenInput.value.length<20000 && els.signatureMode.disabled
    ok.date=els.expValue.textContent==='2030-01-01' && els.algValue.textContent==='test'
    ok.complete=await inspection.token.text()===token && !els.signatureEditor.value
    const page=els.payloadEditor.parentElement.querySelector('input')
    async function jump(value) {
      page.value=value
      page.dispatchEvent(new Event('change'))
      const start=performance.now()
      while (!els.payloadEditor.value.includes('😃') && !els.payloadEditor.value.includes('list')) {
        if (performance.now()-start>3000) throw Error('JWT preview timeout')
        await new Promise(resolve=>requestAnimationFrame(resolve))
      }
    }
    await jump(+page.max-1)
    ok.utf8=els.payloadEditor.value.endsWith('😃')
    els.payloadEditor.value=''
    await jump(+page.max)
    ok.last=els.payloadEditor.value.startsWith('","list"') && els.payloadEditor.value.endsWith('1893456000}')
    const storage=location.protocol==='file:' ? localStorage : sessionStorage
    ok.private=Object.keys(JSON.parse(storage.getItem(STORAGE_KEY))).join()==='signatureMode'
    await open(token+'.')
    ok.parts=rejected()
    await open(make(text+'!'))
    ok.suffix=rejected()
    await open(token.slice(0,-2)+'!.')
    ok.alphabet=rejected()
    await open(header+'.'+toBase64Url(new Uint8Array([255]))+'.'+'a'.repeat(inspection.threshold))
    ok.utf8Error=rejected()
    const first=open(token)
    await open(make('{"small":true}'))
    await first
    ok.latest=!els.tokenInput.readOnly && !els.signatureMode.disabled && els.payloadEditor.value.includes('small')
    const pending=open(token)
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    await pending
    ok.cancel=!els.tokenInput.value && !els.payloadEditor.value && !inspection.token && els.copyBtn.disabled
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',token)
    const paste=new ClipboardEvent('paste',{cancelable:true,clipboardData})
    els.tokenInput.dispatchEvent(paste)
    ok.paste=paste.defaultPrevented && els.tokenInput.readOnly && !els.tokenInput.value
    clearAll()
    const parse=text=>inspectObject(text[Symbol.iterator](),['alg','exp'])
    const claims=parse('{"nested":{"exp":1},"a\\u006cg":"x\\\"y","exp":-12.31E-2}')
    ok.split=claims.alg==='x"y' && claims.exp===-0.1231
    ok.invalid=['[]','{"x":1,}','{"x":01}','{"x":1.}','{"x":-}','{"x":1e+}','{"x":"\\ufoo"}',
      '{"x": [1,]}','{"x": tru}','{"x":2}{}','{"x":"\\q"}','{"x":"a\n"}','{"x":[1}'].every(text=>{
        try { parse(text); return false } catch { return true }
      })
    return ok
  })
  for (const [label, passed] of Object.entries(cases)) assert.ok(passed,'JWT file '+label)
  console.log('JWT files',Object.keys(cases).length)
}

function jwtSample(file,mib,shape) {
  const header=Buffer.from(JSON.stringify({alg:'test',typ:'JWT'})).toString('base64url')+'.'
  const unit=shape==='rows' ? '{"id":1234,"region":"North","active":true},' : 'ABC'
  const prefix=shape==='rows' ? '{"data":[' : '{"data":"'
  const suffix=(shape==='rows' ? 'null]' : '"')+',"exp":1893456000}'
  const size=mib*1048576
  const length=Math.floor((size-header.length-1)*3/4)
  const remaining=length-prefix.length-suffix.length
  const tail=suffix+' '.repeat(remaining%unit.length)
  const signature='.'.padEnd(size-header.length-Math.ceil(length*4/3),'A')
  const hash=require('node:crypto').createHash('sha256')
  fs.writeFileSync(file,header)
  let rest=''
  function write(text) {
    hash.update(text)
    text=rest+text
    const end=text.length-text.length%3
    fs.appendFileSync(file,Buffer.from(text.slice(0,end)).toString('base64url'))
    rest=text.slice(end)
  }
  write(prefix)
  const batch=20000
  for (let n=Math.floor(remaining/unit.length);n>0;n-=batch) write(unit.repeat(Math.min(n,batch)))
  write(tail)
  fs.appendFileSync(file,Buffer.from(rest).toString('base64url')+signature)
  assert.equal(fs.statSync(file).size,size)
  return {length,hash:hash.digest('hex')}
}

async function benchmarkJwt(browser) {
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'jwt-inspector-'))
  const file=path.join(dir,'sample.jwt')
  const digest=async source=>{
    const hash=require('node:crypto').createHash('sha256')
    for await (const chunk of fs.createReadStream(source)) hash.update(chunk)
    return hash.digest('hex')
  }
  try {
    for (const shape of ['string','rows']) for (const mib of [50,100,150]) {
      const expected=jwtSample(file,mib,shape)
      const page=await browser.newPage()
      try {
        await page.goto(pathToFileURL(path.join(__dirname,'jwt_inspector.html')).href)
        const start=Date.now()
        await page.setInputFiles('#jwtFile',file)
        await page.waitForFunction(()=>inspection.token || els.summaryStatus.classList.contains('error'),null,{timeout:120000})
        const ms=Date.now()-start
        assert.equal(await page.textContent('#expValue'),'2030-01-01')
        assert.equal(await page.textContent('#algValue'),'test')
        for (const [name,hash] of [['payload.json',expected.hash],['token.jwt',await digest(file)]]) {
          const [download]=await Promise.all([page.waitForEvent('download'),page.click('[title="Download '+name+'"]')])
          const output=await download.path()
          assert.equal(fs.statSync(output).size,name==='token.jwt' ? mib*1048576 : expected.length)
          assert.equal(await digest(output),hash)
          await download.delete()
        }
        console.log('JWT',shape,mib,'MiB',ms,'ms, token and payload verified')
      } finally { await page.context().close() }
    }
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function main(){
 const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'})
 try {
  if (process.argv.includes('--benchmark-jwt')) await benchmarkJwt(browser)
  if (process.argv.includes('--benchmark-base64')) await benchmarkBase64(browser)
  if (process.argv.includes('--benchmark-time')) await benchmarkTime(browser)
  if (process.argv.includes('--benchmark-log')) await benchmarkLog(browser)
  if (process.argv.includes('--benchmark-json')) await benchmarkJson(browser)
  if (process.argv.includes('--benchmark')) await benchmarkDiff(browser)
  await run(browser, 'diff_viewer', async () => {
    const results = {}
    async function changed(mode, a, b) {
      els.compareMode.value = mode
      els.leftText.value = a
      els.rightText.value = b
      await computeDiff()
      const stats = state.diffData?.stats
      if (!stats) throw Error(els.resultBody.innerText)
      return stats.added + stats.removed + stats.changed
    }
    results.paths = await changed('json','{"a.b":1}','{"a":{"b":1}}') > 0
    results.key = await changed('json','{"__proto__":1}','{}') > 0
    results.large = await changed('json','9007199254740992','9007199254740993') > 0
    results.order = await changed('json','{"y":0,"x":1}','{"x":1,"y":0}') === 0
    results.csv = await changed('csv','id,id,id [2]\n1,2,3','id,id,id [2]\n1,9,3') === 1
    results.schema = await changed('csv','id,name','id,price') > 0
    results.yaml = await changed('yaml','enabled: true # note','enabled: true') === 0
    results.hash = await changed('yaml','v: "a # b"','v: "a # c"') === 1
    results.text = await changed('text','one\ntwo','one\nthree') === 1
    const rows=Array.from({length:20000},(_,i)=>'unique '+i)
    const edited=rows.slice()
    edited.splice(15000,3)
    edited.splice(1000,0,'extra 1','extra 2','extra 3')
    const compare=(x,y)=>buildTextDiff(x.join('\n'), y.join('\n'),buildIgnorePatternInfo(),buildSkipPatternInfo())
    const data=compare(rows,edited)
    results.long=data.stats.added===3 && data.stats.removed===3 && data.stats.changed===0
    results.export=buildExportHtml(data).includes('extra 3')
    results.one=compare(rows,rows.map((v,i)=>i===9000?'changed':v)).stats.changed===1
    setViewMode('unified')
    results.unified=els.resultBody.innerText.includes('three')
    setViewMode('side')
    results.side=els.resultBody.innerText.includes('two')
    results.flow = await changed('yaml','config: {port: 80, list: [a, b]}','config:\n  list:\n    - a\n    - b\n  port: 80') === 0
    results.alias = await changed('yaml','a: &x [1, 2]\nb: *x','a: [1, 2]\nb:\n - 1\n - 2') === 0
    results.multiline = await changed('yaml','msg: |-\n  one\n  two','msg: "one\\ntwo"') === 0
    results.merge = await changed('yaml','base: &default {retries: 2}\napi: {<<: *default, path: /}','base: {retries: 2}\napi: {path: /, retries: 2}') === 0
    results.documents = await changed('yaml','---\nx: 1\n---\ny: 2','---\nx: 1\n---\ny: 3') === 1
    results.keyTypes = await changed('yaml','1: example','"[1]": example') > 0
    results.yamlInteger = await changed('yaml','id: 9007199254740992','id: 9007199254740993') === 1
    els.leftText.value='x: 1\nx: 2'
    await computeDiff()
    results.badYaml = !state.diffData && els.resultBody.innerText.includes('line 2')
    const after = rows.slice()
    after[101]='first replacement'
    after[102]='same group'
    after[18000]='last replacement'
    results.large = await changed('text',rows.join('\n'),after.join('\n')) === 3
    results.window = document.querySelectorAll('.diff-row').length < 500
    const next = document.getElementById('nextChange')
    next.click()
    results.group = document.querySelectorAll('.diff-row.current-change').length === 2
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'F7',bubbles:true}))
    results.jump = document.querySelector('.current-change')?.innerText.includes('last replacement')
    setViewMode('unified')
    results.keep = document.querySelector('.current-change')?.innerText.includes('unique 18000')
    els.toggleSameBtn.click()
    results.hide = document.querySelectorAll('.u-line.current-change').length === 2 &&
      !document.querySelector('.u-line[data-kind="same"]')
    document.getElementById('prevChange').click()
    results.back = document.querySelector('.current-change')?.innerText.includes('unique 101')
    const report = buildExportHtml(state.diffData)
    const reportBody = new DOMParser().parseFromString(report,'text/html').body
    results.allRows = reportBody.textContent.includes('unique 19999') &&
      reportBody.textContent.includes('last replacement') && reportBody.querySelectorAll('.u-line').length===20006
    els.toggleSameBtn.click()
    setViewMode('side')
    const task = computeDiff()
    document.getElementById('cancelDiff').click()
    await task
    results.cancel = !state.diffData && els.downloadBtn.disabled && els.resultBody.innerText.includes('cancel')
    const old = computeDiff()
    await changed('text','old','new')
    await old
    results.latest = state.diffData.rows.length === 1 && state.diffData.rows[0].rightText === 'new'
    const long='x'.repeat(20000)
    results.capped=await changed('text',long,'y'.repeat(20000))===1 && state.diffData.simplified
    const single=rows.slice()
    single[15555]='DIFFERENT'
    results.single=await changed('text',rows.join('\n'),single.join('\n'))===1
    const whole=buildExportHtml(state.diffData)
    results.singleExport=(whole.match(/class="u-line u-change"/g)||[]).length===2 &&
      whole.includes('unique 19999')
    document.getElementById('nextChange').click()
    results.singleJump=document.querySelector('.current-change')?.innerText.includes('DIFFERENT')
    const clearTask = computeDiff()
    clearAll()
    await clearTask
    results.clear = !state.diffData && !els.leftText.value && !els.rightText.value && next.disabled
    results.unchanged = await changed('text','same','same') === 0 && next.disabled
    results.env = await changed('env','A=1\nB=2','B=2\nA=1') === 0
    results.log = await changed('log','INFO hello','INFO world') === 1
    results.csvFilter = await changed('csv','key,cost\nA,1','key,cost\nA,2') === 1
    setCsvSelectedColumns(['key'])
    await computeDiff()
    results.csvSelection = state.diffData.stats.same === 1
    return results
  })
  await run(browser, 'json_formatter', async () => {
    const ok = {}
    for(const input of ['9007199254740993','1e400','-0','1.2300','null']){
      els.editor.value=input
      await parseAndFormat()
      ok[input]=els.editor.value===input && !els.downloadBtn.disabled && els.treeRoot.innerText.includes(input)
    }
    const dup='{"a":1,"a":2}'
    els.editor.value=dup
    await parseAndFormat()
    ok.duplicate=els.editor.value.includes('1') && els.editor.value.includes('2')
    els.editor.value='{"x":123}'
    await parseAndFormat()
    els.editor.value='{"x":456}'
    els.editor.dispatchEvent(new Event('input'))
    ok.stale=!els.treeRoot.innerText.includes('123')
    const pair=await Promise.all([runFormatWorker('{"n":1}',true),runFormatWorker('{"n":2}',true)])
    ok.parallel=pair[1].formatted.includes('2')
    els.editor.value=JSON.stringify(Array.from({length:3000},(_,i)=>({id:i,name:'entry '+i})))
    await parseAndFormat()
    ok.bounded=els.treeRoot.querySelectorAll('*').length<10000
    els.treeRoot.querySelector('button.toggle').click()
    ok.page=els.treeRoot.innerText.includes('entry 99') && !els.treeRoot.innerText.includes('entry 100')
    els.treeRoot.querySelector('button.action-btn').click()
    ok.more=els.treeRoot.innerText.includes('entry 100')
    els.editor.value='{"z":1,"3":2,"1":3}'
    await parseAndFormat()
    ok.order=els.editor.value.replace(/\s/g,'')==='{"z":1,"3":2,"1":3}'
    els.editor.value='{"a":1}'
    const task=parseAndFormat()
    els.editor.value='new input'
    els.editor.dispatchEvent(new Event('input'))
    await task
    ok.latest=els.editor.value==='new input'
    return ok
  })
  await run(browser, 'log_viewer', async () => {
    const ok={}
    state.rawText='INFO sample123\nERROR failed'
    await parseCurrentText()
    state.includePatternsText='INFO sample123'
    await applyFilters()
    ok.search=serializeFilteredEntries()==='INFO sample123'
    const result=await parseLogs('ERROR first\n2026-12-01 08:15:00 next\ninfo ok\nwarn retry\nERRORS: 0','auto')
    ok.boundaries=result.entries.length===5 && result.counts.ERROR===1
    const pair=await Promise.all([parseLogs('INFO first','auto'),parseLogs('INFO second','auto')])
    ok.parallel=pair[1].entries[0].raw[0]==='INFO second'
    state.includePatternsText=''
    state.rawText='INFO first\n'.repeat(10000)
    const first=parseCurrentText()
    state.rawText='INFO second'
    await Promise.all([first,parseCurrentText()])
    ok.latest=serializeFilteredEntries()==='INFO second'
    const pending=parseCurrentText()
    clearAll()
    await pending
    ok.clear=!state.entries.length
    const trace=await parseLogs('ERROR failed\njava.lang.RuntimeException: fail\n    at app.run()\nINFO ok','auto')
    ok.trace=trace.entries.length===2 && trace.entries[0].raw.length===3
    return ok
  })
  await run(browser, 'timestamp_converter', () => {
    const ok={}
    for (const s of ['1700000000123','1700000000000','{"at":"1700000000"}','{"id":9007199254740993,"ts":1700000000123}','{"__proto__":"keep","t":1700000000}','time=1700000000.25','946684800']){
      els.input.value=s
      updateFromLeft()
      const output=els.output.value
      updateFromRight()
      ok[s]=output.includes('T') && els.input.value.replace(/\s/g,'')===s && !output.includes('Z`.25')
    }
    els.output.value='`2024-02-31T12:00:00Z`'
    updateFromRight()
    ok.invalid=els.input.value===els.output.value
    els.input.value='{"when":"1700000000000","id":123,"event":"a\\"b"}'
    updateFromLeft()
    els.output.value=els.output.value.replace('20.000Z','21.000Z')
    updateFromRight()
    ok.typed=JSON.parse(els.input.value).when==='1700000001000'
    els.input.value='event=1700000000\n'.repeat(250)
    updateFromLeft()
    ok.summary=els.matchCount.textContent==='250' && els.summaryTable.rows.length===101
    els.summaryTable.querySelector('button').click()
    ok.more=els.summaryTable.rows.length===201
    return ok
  })
  await run(browser, 'base64_tool', async () => {
    const ok={}
    for (const s of ['Привет 🌍','\uFEFFHello','abc']){
      els.left.value=s;updateFromLeft();updateFromRight()
      ok[s]=els.left.value===s
    }
    els.right.value='%%%';updateFromRight()
    ok.invalid=!els.left.value
    els.left.value='first';els.left.dispatchEvent(new Event('input'))
    els.right.value='c2Vjb25k';els.right.dispatchEvent(new Event('input'))
    await new Promise(resolve=>setTimeout(resolve,200))
    ok.latest=els.left.value==='second'
    saveStateNow()
    els.left.value='x'.repeat(3*1024*1024);updateFromLeft();saveStateNow()
    els.left.value='';els.right.value='';restoreState()
    ok.large=els.left.value.length===3*1024*1024
    els.right.value='%%%';updateFromRight();els.paddingBtn.click()
    ok.mode=els.right.value==='%%%' && els.copyBtn.disabled
    els.right.value='8J-Ygw';updateFromRight()
    ok.url=els.left.value==='😃'
    return ok
  })
  await run(browser, 'jwt_inspector', () => {
    const ok={}
    els.tokenInput.value='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZW1vIn0.AA'
    decodeTokenInput()
    ok.valid=els.payloadEditor.value.includes('demo')
    els.tokenInput.value='incomplete';decodeTokenInput()
    ok.stale=!els.payloadEditor.value && els.algValue.textContent==='n/a'
    els.tokenInput.value='';decodeTokenInput()
    ok.empty=!els.headerEditor.value && !els.payloadEditor.value && !els.signatureEditor.value
    els.headerEditor.value='null';els.payloadEditor.value='{}'
    try {rebuildTokenFromParts();ok.invalid=els.copyBtn.disabled} catch {ok.invalid=false}
    clearAll()
    ok.clear=!els.tokenInput.value && !els.payloadEditor.value
    return ok
  })
 } finally {await browser.close()}
 if(failed)process.exitCode=1
}
main().catch(e=>{console.error(e);process.exitCode=1})
