// Usage: node tests/test_portal.mjs <project_dir> [desktop|mobile] [offline]
// Walks the real student journey through the UI for every platform in INDEX.csv.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';

const root = path.resolve(process.argv[2] || '.');
const mode = process.argv[3] || 'desktop';
const offline = process.argv[4] === 'offline';
const idx = JSON.parse(fs.readFileSync(path.join(root, 'assets/platforms-index.json'), 'utf8')).platforms;
const gradeNames = {5:'الخامس',6:'السادس',7:'السابع',8:'الثامن',9:'التاسع',10:'العاشر',11:'الحادي عشر',12:'الثاني عشر'};
const semName = {1:'الأول',2:'الثاني'};
const url = pathToFileURL(path.join(root, 'index.html')).href;

const browser = await chromium.launch();
const ctx = await browser.newContext(mode === 'mobile'
  ? { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
if (offline) await ctx.setOffline(true);
const page = await ctx.newPage();
const errors = [];
const hook = p => { p.on('pageerror', e => errors.push(p.url().split('/').slice(-2).join('/') + ' :: ' + e.message)); };
hook(page);
page.on('framenavigated', f => {});
const results = []; let fail = 0;
await page.goto(url);
const portalErr = errors.length;

for (const p of idx) {
  const tag = p.file; const issues = [];
  try {
    await page.goto(url + '#'); await page.evaluate(() => { location.hash = ''; });
    await page.waitForSelector('#grades .grade-btn');
    await page.click(`#grades .grade-btn[data-g="${p.grade}"]`);
    await page.waitForSelector(`#subjects a.btn[href^="#/g${p.grade}/"]`);
    // only this grade's subjects must be present
    const links = await page.$$eval('#subjects a.btn', as => as.map(a => a.getAttribute('href')));
    if (links.some(h => !h.startsWith(`#/g${p.grade}/`))) issues.push('منصة من صف آخر ظاهرة');
    const sel = `#subjects a.btn[href="#/g${p.grade}/${p.slug}/t${p.semester}"]`;
    if (!(await page.locator(sel).count())) { issues.push('زر الفصل غير ظاهر'); throw new Error('no button'); }
    await page.locator(sel).click();
    await page.waitForSelector('#platform-view.active');
    const fh = await page.$('#platform-frame'); const fr = await fh.contentFrame();
    await fr.waitForLoadState('load', { timeout: 30000 });
    const furl = decodeURIComponent(fr.url());
    if (!furl.endsWith(p.file)) issues.push('الإطار فتح ملفًا مختلفًا: ' + furl);
    const title = await fr.title();
    if (!title.includes('الصف ' + gradeNames[p.grade]) || !title.includes('الفصل ' + semName[p.semester])) issues.push('عنوان المنصة لا يطابق: ' + title);
    // platform actually rendered content (not blank)
    await fr.waitForFunction(() => document.body && document.body.innerText.trim().length > 200, null, { timeout: 15000 });
    // sample functionality: platform's own nav + quiz/storage namespace
    const prefix = await fr.evaluate(() => (typeof PREFIX !== 'undefined') ? PREFIX : null);
    const expect = p.file.split('/')[1].replace('.html', '');
    if (prefix !== expect) issues.push('بادئة التخزين غير متوقعة: ' + prefix);
    // no horizontal scroll in portal-level frame container
    const hs = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    if (hs) issues.push('تمرير أفقي في الصفحة الرئيسية');
    // back to portal
    await page.click('#back-btn');
    await page.waitForSelector('#portal:not(.hidden)');
    const stillActive = await page.$eval('.grade-btn.active', b => b.dataset.g).catch(() => null);
    if (+stillActive !== p.grade) issues.push('الرجوع لم يعد إلى الصف');
    const blank = await page.$eval('#platform-frame', f => f.src);
    if (!blank.startsWith('about:blank')) issues.push('الإطار لم يُفرَّغ بعد الرجوع');
  } catch (e) { if (!issues.length) issues.push('استثناء: ' + e.message.split('\n')[0]); }
  if (issues.length) fail++;
  results.push({ file: tag, ok: !issues.length, issues });
}
const jsErr = errors.slice(portalErr);
const out = { mode, offline, total: idx.length, pass: idx.length - fail, fail, jsErrors: errors, portalLoadJsErrors: portalErr, failures: results.filter(r => !r.ok) };
fs.writeFileSync(path.join(process.env.OUT || '/tmp', `portal_${mode}${offline ? '_offline' : ''}.json`), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ mode, offline, total: out.total, pass: out.pass, fail: out.fail, jsErrors: errors.length, sampleFail: out.failures.slice(0, 5) }, null, 1));
await browser.close();
