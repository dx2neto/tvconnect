const { chromium } = require('playwright');
(async()=>{
  const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1280,height:1400},deviceScaleFactor:2});
  await p.goto('http://localhost:8080/',{waitUntil:'networkidle',timeout:30000});
  await p.waitForTimeout(3500); // deixa logos carregarem
  await p.screenshot({path:'painel.png',fullPage:true});
  console.log('screenshot ok');
  await b.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
