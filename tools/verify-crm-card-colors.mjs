import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { crmFixture } from './test-crm-kanban.mjs'
const { chromium } = await import(pathToFileURL(resolve(process.argv[2], 'playwright/index.mjs')).href)
const server = spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5193','--strictPort'],{windowsHide:true,stdio:'pipe'})
let browser
try {
  await new Promise((ready,reject) => {
    const timeout = setTimeout(() => reject(new Error('Vite timeout')),15000)
    server.stdout.on('data',data => { if(String(data).includes('Local:')) { clearTimeout(timeout); ready() } })
    server.on('exit',code => { clearTimeout(timeout); reject(new Error('Vite exited '+code)) })
  })
  browser = await chromium.launch({channel:'msedge',headless:true})
  const page = await browser.newPage({viewport:{width:1440,height:1050}}), errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const levels=['abordagem','negociacao','fechamento'], stages=['leads_spike','inscrito_parcial','inscrito']
  const rows=crmFixture().slice(0,3).map((row,index)=>({ ...row,owner_id:'seller-1',has_inscription:false,
    current_data:{...row.current_data,nome:['Pessoa Abordagem','Pessoa Negociação','Pessoa Fechamento'][index],process_stage:stages[index],interaction_level:levels[index]},
  }))
  await page.route('https://fonts.googleapis.com/**',r=>r.abort())
  await page.route('https://fonts.gstatic.com/**',r=>r.abort())
  await page.route('**/src/main.tsx',r=>r.fulfill({contentType:'application/javascript',body:"import '/tools/crm-preview-entry.tsx'"}))
  await page.route('**/rest/v1/**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(r.request().url().includes('/rpc/')
    ? {members:[{id:'seller-1',nome:'Vendedor Teste',role:'captacao'}],loss_reasons:[],config:{cutoff:'2026-11-15',include_history:false,history_limit:200,loss_version:1,workflow_version:1}} : rows)}))
  await page.goto('http://127.0.0.1:5193/',{waitUntil:'domcontentloaded'})
  await page.getByRole('button',{name:'Abrir ficha de Pessoa Abordagem',exact:true}).waitFor()
  const output=resolve('outputs/crm-card-colors-check'); await mkdir(output,{recursive:true})
  const contrast = async card => {
    const readings = await card.evaluate(root => {
      const rgba = value => { const values=value.match(/[\d.]+/g).map(Number); return [values[0],values[1],values[2],values[3]??1] }
      const background = element => {
        const path=[]; for(let parent=element;parent;parent=parent.parentElement) path.unshift(parent)
        let color=[255,255,255]
        for(const node of path) { const [r,g,b,a]=rgba(getComputedStyle(node).backgroundColor); color=[r,g,b].map((v,i)=>v*a+color[i]*(1-a)) }
        return color
      }
      const luminance = color => { const c=color.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4); return c[0]*.2126+c[1]*.7152+c[2]*.0722 }
      const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT), result=[]
      while(walker.nextNode()) {
        const node=walker.currentNode, element=node.parentElement
        if(!node.textContent.trim() || !element.getClientRects().length || element.closest('[disabled]')) continue
        const text=luminance(rgba(getComputedStyle(element).color).slice(0,3)), bg=luminance(background(element))
        result.push({text:node.textContent.trim(),ratio:(Math.max(text,bg)+.05)/(Math.min(text,bg)+.05)})
      }
      return result
    })
    assert.ok(readings.length>=8)
    for(const reading of readings) assert.ok(reading.ratio>=4.5,`${reading.text}: contrast ${reading.ratio.toFixed(2)}`)
  }
  const expected=['rgb(7, 89, 133)','rgb(253, 224, 71)','rgb(22, 101, 52)']
  for(let i=0;i<3;i++) {
    const card=page.locator(`[data-contact-id="c${i+1}"]`)
    assert.equal(await card.evaluate(node=>getComputedStyle(node).backgroundColor),expected[i])
    await contrast(card)
    await card.getByRole('button',{name:/Abrir ficha/}).hover()
    await contrast(card)
  }
  await page.mouse.move(0,0)
  await page.screenshot({path:resolve(output,'cards-desktop.png'),fullPage:true})
  const boxes = await page.locator('[data-contact-id]').evaluateAll(cards => cards.map(card => {
    const box=card.getBoundingClientRect(); return { x:box.x,y:box.y,right:box.right,bottom:box.bottom }
  }))
  const x=Math.min(...boxes.map(box=>box.x)), y=Math.min(...boxes.map(box=>box.y))
  await page.screenshot({path:resolve(output,'cards-preview.png'),clip:{x,y,width:Math.max(...boxes.map(box=>box.right))-x,height:Math.max(...boxes.map(box=>box.bottom))-y}})
  await page.setViewportSize({width:390,height:844})
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
  for(let i=0;i<3;i++) {
    const card=page.locator(`[data-contact-id="c${i+1}"]`)
    await card.scrollIntoViewIfNeeded()
    await contrast(card)
    await card.screenshot({path:resolve(output,`card-${levels[i]}-mobile.png`)})
  }
  assert.deepEqual(errors,[])
  console.log('PASS: blue/yellow/green full-card fills, every rendered card text contrast >=4.5 including hover/badges/actions, desktop/mobile and no horizontal page overflow.')
} finally { if(browser) await browser.close(); server.kill() }
