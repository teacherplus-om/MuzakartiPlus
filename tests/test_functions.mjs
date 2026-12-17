// Usage: node tests/test_functions.mjs <project_dir>
// Opens each platform via its deep link inside the portal, visits every platform section,
// runs a short quiz, then checks that each platform wrote ONLY its own storage key.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const root = path.resolve(process.argv[2] || '.');
const idx = JSON.parse(fs.readFileSync(path.join(root, 'assets/platforms-index.json'), 'utf8')).platforms;
const url = pathToFileURL(path.join(root, 'index.html')).href;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message));
const fails = []; let ok = 0; const viewsSeen = new Set();
for (const p of idx) {
  const issues = [];
  try {
    await page.goto(url + `#/g${p.grade}/${p.slug}/t${p.semester}`);
    await page.reload();
    await page.waitForSelector('#platform-view.active');
    const fr = await (await page.$('#platform-frame')).contentFrame();
    await fr.waitForFunction(() => typeof go === 'function' && typeof NAV !== 'undefined' && document.querySelector('#app')?.innerText.length > 50, null, { timeout: 30000 });
    const r = await fr.evaluate(async () => {
      const out = { bad: [], views: [] };
      for (const n of NAV) {
        try { go(n[0]); await new Promise(r => setTimeout(r, 30)); out.views.push(n[0]);
          if (!document.querySelector('#app').innerText.trim()) out.bad.push('قسم فارغ: ' + n[0]); }
        catch (e) { out.bad.push('خطأ في القسم ' + n[0] + ': ' + e.message); }
      }
      // short quiz
      try {
        go('quiz'); startQuiz(); let guard = 0;
        while (!quiz.done && guard++ < 50) { const m = document.querySelector('.q-card input[type=radio], .q-card .opt, .q-card button'); quizNext(); await new Promise(r => setTimeout(r, 5)); }
        if (!document.querySelector('.score-hero')) out.bad.push('الاختبار لم ينتهِ بنتيجة');
      } catch (e) { out.bad.push('خطأ في الاختبار: ' + e.message); }
      out.prefix = PREFIX;
      return out;
    });
    r.views.forEach(v => viewsSeen.add(v));
    if (r.bad.length) issues.push(...r.bad);
    if (r.prefix !== p.file.split('/')[1].replace('.html', '')) issues.push('بادئة غير متوقعة');
  } catch (e) { issues.push('استثناء: ' + e.message.split('\n')[0]); }
  if (issues.length) fails.push({ file: p.file, issues }); else ok++;
}
// storage isolation: every platform has its own key, holding exactly its own single quiz result
const keys = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('studyplus_')));
const expectedKeys = idx.map(p => p.file.split('/')[1].replace('.html', '') + '_data_v1');
const missing = expectedKeys.filter(k => !keys.includes(k));
const foreign = keys.filter(k => !expectedKeys.includes(k));
const mixed = await page.evaluate((ks) => ks.filter(k => { try { const s = JSON.parse(localStorage.getItem(k)); return (s.quizResults || []).length !== 1; } catch (e) { return true; } }), expectedKeys);
const out = { total: idx.length, pass: ok, fail: fails.length, failures: fails, jsErrors: errors, storage: { keys: keys.length, missing, foreign, platformsWithUnexpectedResultCount: mixed }, sections: [...viewsSeen] };
fs.writeFileSync(path.join(process.env.OUT || '/tmp', 'functions.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ total: out.total, pass: out.pass, fail: out.fail, jsErrors: errors.length, storage: { keys: keys.length, missing: missing.length, foreign: foreign.length, unexpectedResultCount: mixed.length }, sections: out.sections.length, sampleFail: fails.slice(0, 4) }, null, 1));
await browser.close();
