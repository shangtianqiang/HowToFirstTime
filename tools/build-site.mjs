import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, relative, dirname } from 'node:path';
import { marked } from 'marked';
import { root, parseFrontMatter } from './lib.mjs';

const VOLATILITY = { S: '稳定', M: '易变', H: '高频变动' };
const RISK_CLASS = { '低': 'risk-low', '中': 'risk-mid', '高': 'risk-high' };

async function walkMarkdown(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkMarkdown(full)));
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(full);
  }
  return files;
}

const allFiles = (await walkMarkdown(root)).sort();

const pages = [];
for (const file of allFiles) {
  const text = await readFile(file, 'utf8');
  const fm = parseFrontMatter(text) || {};
  const isArticle = Boolean(fm.id && /^[A-J]-\d{2}$/.test(String(fm.id)));
  pages.push({ file, relativePath: relative(root, file).replaceAll('\\', '/'), text, fm, isArticle });
}

const articles = pages
  .filter((page) => page.isArticle)
  .sort((a, b) => String(a.fm.id).localeCompare(String(b.fm.id)));
const articleIndex = new Map(articles.map((page, i) => [page.fm.id, i]));

function renderMarkdown(text) {
  let html = marked.parse(text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, ''), { gfm: true });

  const headings = [];
  let sectionNo = 0;
  html = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, inner) => {
    const id = `sec-${sectionNo}`;
    headings.push({ id, text: inner.replace(/<[^>]+>/g, '').trim() });
    sectionNo += 1;
    return `<h2 id="${id}">${inner}</h2>`;
  });

  html = html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  html = html.replaceAll(/((?:href|src)="[^"]*)\.md(")/g, '$1.html$2');
  html = html.replaceAll('.md</a>', '.html</a>');

  const h1 = html.match(/<h1>([\s\S]*?)<\/h1>/);
  const title = h1 ? h1[1].replace(/<[^>]+>/g, '').trim() : '';
  if (h1) html = html.replace(h1[0], '');

  return { html, headings, title };
}

const CSS = `
  /* ============ 设计变量：黑白报刊，荧光黄只用来划重点 ============ */
  :root { --bg: #fff; --ink: #000; --body: #333; --muted: #5c5c5c; --rule: #cfcfcf; --quiet: #f4f4f4; --hi: #ffd600; --accent: #000; --mark: linear-gradient(transparent 52%, var(--hi) 52%, var(--hi) 94%, transparent 94%);
    --serif: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "Noto Serif CJK SC", STSong, serif; --sans: "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif; }
  :focus-visible { outline: 3px solid #000; outline-offset: 2px; box-shadow: 0 0 0 6px var(--hi); }

  /* 文章页共用骨架：宽屏时目录固定在左侧，正文单栏 */
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; -webkit-font-smoothing: antialiased; color: var(--ink); background: var(--bg); font-family: var(--sans); font-size: 17px; line-height: 1.8; }
  .topbar { position: sticky; top: 0; z-index: 20; }
  .topbar-in, .footer-in { width: min(1120px, calc(100% - 48px)); margin: 0 auto; }
  .topbar-in { display: flex; align-items: center; height: 60px; }
  .brand { display: inline-flex; align-items: center; gap: 12px; text-decoration: none; color: inherit; }
  .brand-mark { display: grid; place-content: center; width: 32px; height: 32px; line-height: 1; }
  .home { margin-left: auto; text-decoration: none; white-space: nowrap; font-size: 14px; }
  .page { width: min(1120px, calc(100% - 48px)); margin: 0 auto; padding: 32px 0 80px; }
  .page > * { min-width: 0; }
  .crumbs { font-size: 14px; color: var(--muted); } .crumbs a { color: inherit; }
  .post-title { margin: 20px 0; text-wrap: balance; }
  .meta-chips { display: flex; flex-wrap: wrap; font-size: 14px; } .chip { white-space: nowrap; }
  .toc a { display: block; text-decoration: none; }
  .content { margin-top: 32px; overflow-wrap: break-word; }
  .content > :first-child { margin-top: 0; }
  .content h2, .content h3 { line-height: 1.4; scroll-margin-top: 80px; }
  .content h2 { margin: 56px 0 16px; } .content h3 { margin: 32px 0 8px; }
  .content p { margin: 12px 0; } .content ul, .content ol { margin: 12px 0; padding-left: 1.4em; } .content li { margin: 8px 0; }
  .content li input { width: 16px; height: 16px; margin: 0 8px 0 0; vertical-align: -2px; accent-color: var(--accent); }
  .content blockquote { margin: 20px 0; } .content blockquote p { margin: 0; } .content blockquote p + p { margin-top: 8px; }
  .content code { font-size: .86em; background: var(--quiet); padding: 2px 6px; border-radius: 4px; word-break: break-all; }
  .content pre { overflow-x: auto; padding: 20px; background: var(--quiet); } .content pre code { padding: 0; background: none; word-break: normal; }
  .content hr { border: 0; border-top: 1px solid var(--rule); margin: 40px 0; } .content img { max-width: 100%; }
  .table-wrap { overflow-x: auto; margin: 20px 0; } .content table { width: 100%; border-collapse: collapse; font-size: 15px; line-height: 1.6; }
  .content th, .content td { padding: 12px 16px 12px 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--rule); min-width: 5em; }
  .content td a, .content td code { word-break: break-all; } .content th { white-space: nowrap; }
  .ext-box { margin-top: 48px; } .ext-box h2 { margin: 0 0 8px; font-size: 18px; } .ext-box a { display: block; padding: 6px 0; }
  .neighbor { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 48px; }
  .neighbor a { display: flex; flex-direction: column; gap: 4px; padding: 20px; text-decoration: none; color: inherit; } .neighbor .next { text-align: right; }
  .neighbor .dir { font-size: 14px; } .neighbor .name { font-weight: 600; }
  .back-row { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; font-size: 14px; } .back-row a { text-decoration: none; }
  .footer-in { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 24px; font-size: 13px; } .footer-in > span:first-child { margin-right: auto; } footer a { color: inherit; }
  .sf-icons { display: flex; gap: 9px; } .ficon { width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex: none; cursor: pointer; text-decoration: none; transition: transform .15s, filter .15s; } .ficon:hover { transform: translateY(-2px); filter: brightness(1.12); } .ficon:focus-visible { outline: 2px solid #fff; outline-offset: 3px; } .ficon svg { width: 19px; height: 19px; display: block; }
  .ficon-github { background: #fff; } .ficon-wechat { background: #07c160; } .ficon-zhihu { background: #0066ff; } .ficon-toutiao { background: #f04142; } .ficon-xhs { background: #ff2442; } .ficon-csdn { background: #e80018; }
  .sf-qr { position: fixed; inset: 0; margin: auto; height: fit-content; width: min(320px, calc(100vw - 40px)); border: 0; border-radius: 16px; padding: 26px 26px 22px; background: #fff; text-align: center; } .sf-qr::backdrop { background: rgba(0,0,0,.72); } .sf-qr img { width: 220px; height: 220px; display: block; margin: 0 auto 16px; border-radius: 8px; } .sf-qr p { margin: 0; color: #000; font-size: 15px; font-weight: 600; } .sf-qr small { display: block; font-weight: 400; color: #6b6b6b; font-size: 12px; margin-top: 4px; }
  .sf-qr button { position: absolute; top: 8px; right: 10px; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; font-size: 24px; line-height: 1; color: #6b6b6b; cursor: pointer; } .sf-qr button:hover { color: #000; background: #f0f0f0; }
  @media (max-width: 760px) { .sf-icons { width: 100%; gap: 14px; margin-top: 10px; } .ficon { width: 40px; height: 40px; border-radius: 10px; } .ficon svg { width: 25px; height: 25px; } }
  @media (min-width: 1000px) {
    .page:has(> .toc) { display: grid; grid-template-columns: 232px minmax(0, 1fr); column-gap: 72px; align-content: start; }
    .page:has(> .toc) > * { grid-column: 2; }
    .page > .toc { grid-column: 1; grid-row: 1 / span 9; align-self: start; position: sticky; top: 84px; max-height: calc(100vh - 108px); overflow-y: auto; }
    .page:not(:has(> .toc)) { max-width: 820px; }
  }
  @media (max-width: 999px) { .toc { display: flex; gap: 8px; overflow-x: auto; margin-top: 24px; scrollbar-width: none; } .toc a { white-space: nowrap; flex: none; } }
  @media (max-width: 760px) { body { font-size: 16px; } .page, .topbar-in, .footer-in { width: calc(100% - 32px); } .neighbor { grid-template-columns: 1fr; } .neighbor .next { text-align: left; } }
  @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }

  /* ============ 视觉样式 ============ */
  a { color: #000; text-underline-offset: 4px; text-decoration-thickness: 1px; } .topbar { background: #000; color: #fff; } .brand-mark { width: 32px; height: 32px; } .brand-mark svg { display: block; } .brand strong { font-family: var(--serif); font-size: 19px; } .home { color: #fff; border: 1px solid #fff; border-radius: 6px; padding: 4px 14px; } .home:hover { background: #fff; color: #000; }
  .post-title { font-family: var(--serif); font-weight: 900; font-size: clamp(40px, 6vw, 76px); line-height: 1.2; word-break: keep-all; overflow-wrap: anywhere; } body:not([data-article]) .post-title { font-size: clamp(34px, 4.6vw, 58px); } .meta-chips { gap: 4px 24px; padding: 14px 0; border-block: 1px solid #000; font-size: 15px; color: var(--muted); } .chip b { color: #000; } .risk-high b { background: var(--hi); padding: 0 8px; } .risk-mid b { border-bottom: 1.5px solid #000; }
  .toc a { font-family: var(--serif); font-weight: 700; font-size: 17px; line-height: 1.45; padding: 9px 0; color: #000; border-bottom: 1px solid var(--rule); } .toc a:hover { background: var(--hi); } @media (min-width: 1000px) { .page > .toc { border-top: 3px solid #000; } } @media (max-width: 999px) { .toc a { border: 1px solid #000; border-radius: 6px; padding: 4px 12px; font-size: 15px; } }
  .content h2 { font-family: var(--serif); font-weight: 900; font-size: 38px; padding-top: 16px; border-top: 3px solid #000; } .content h3 { font-size: 20px; } .content blockquote { font-family: var(--serif); font-size: 20px; line-height: 1.75; } .content blockquote strong { background: var(--mark); }
  /* 荧光笔只划速查和避坑两处 */
  [data-article] #sec-0 { background: #000; color: #fff; border: 0; border-radius: 16px 16px 0 0; margin-bottom: 0; padding: 28px 32px 4px; } [data-article] #sec-0 + ul { background: #000; color: #e6e6e6; margin-top: 0; padding: 4px 32px 28px; border-radius: 0 0 16px 16px; list-style: none; } [data-article] #sec-0 + ul strong { color: #000; background: var(--hi); padding: 0 6px; } [data-article] #sec-0 + ul a { color: #fff; } [data-article] #sec-0 + ul code { background: #333; } [data-article] #sec-4 + :is(ul, ol) strong { background: var(--mark); }
  .content th { border-bottom: 1.5px solid #000; } .ext-box { border: 1.5px solid #000; border-radius: 16px; padding: 24px 28px; } .ext-box h2 { font-family: var(--serif); font-size: 23px; } .neighbor a { border: 1.5px solid #000; border-radius: 16px; } .neighbor a:hover { background: var(--hi); } .neighbor .name { font-family: var(--serif); font-size: 20px; } .back-row a { border: 1px solid #000; border-radius: 6px; padding: 5px 16px; } footer { background: #000; color: #cfcfcf; padding: 32px 0; }
  .content li:has(> input[type="checkbox"]) { list-style: none; margin-left: -1.4em; }
  .content td:has(> a[href^="http"]) { min-width: 15em; }
  @media (max-width: 760px) { .content td:nth-child(n+2) { min-width: 7em; } }
`;

function esc(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function chip(label, value, extraClass = '') {
  if (!value) return '';
  return `<span class="chip ${extraClass}">${esc(label)}<b>${esc(value)}</b></span>`;
}

// 拓展内容（cases/comparisons/cities/deep）按条目 ID 归档，供文章页挂「拓展阅读」
const EXT_TYPES = { cases: '案例复盘', comparisons: '对比决策表', cities: '主要城市对照', deep: '专题长文' };
const extMap = new Map();
for (const page of pages) {
  const m = page.relativePath.match(/^(cases|comparisons|cities|deep)\/([A-J]-\d{2})-/);
  if (m && !page.isArticle) {
    const id = m[2];
    if (!extMap.has(id)) extMap.set(id, []);
    extMap.get(id).push({ type: EXT_TYPES[m[1]], href: page.relativePath.replace(/\.md$/, '.html') });
  }
}

function buildPage(page, html, headings, title, depth, extLinks = []) {
  const rootLink = depth === 0 ? 'index.html' : '../'.repeat(depth) + 'index.html';
  const meta = page.fm;
  const isArticle = page.isArticle;

  const chips = [];
  if (isArticle) {
    chips.push(`<span class="chip status-${esc(meta.status)}"><b>${esc(meta.status)}</b></span>`);
    chips.push(chip('栏目 ', meta.domain));
    chips.push(chip('最近核实 ', meta.last_verified));
    chips.push(chip('来源 ', `${meta.source_count} 条`));
    chips.push(chip('耗时 ', meta.duration));
    chips.push(chip('花费 ', meta.cost));
    chips.push(chip('风险 ', meta.risk, RISK_CLASS[meta.risk] || ''));
    chips.push(chip('时效 ', VOLATILITY[meta.volatility] || meta.volatility));
    chips.push(chip('适用 ', meta.region));
  }

  const toc = headings.length > 1
    ? `<nav class="toc" aria-label="本页目录">${headings.map((h) => `<a href="#${h.id}">${esc(h.text)}</a>`).join('')}</nav>`
    : '';

  let neighborHtml = '';
  if (isArticle) {
    const idx = articleIndex.get(meta.id);
    const prev = articles[idx - 1];
    const next = articles[idx + 1];
    const cell = (target, dir, label) => target
      ? `<a class="${dir}" href="${encodeURI(relative(dirname(page.file), target.file).replaceAll('\\', '/').replace(/\.md$/, '.html'))}"><span class="dir">${label}</span><span class="name">${esc(target.fm.id)} ${esc(target.fm.title)}</span></a>`
      : `<span></span>`;
    neighborHtml = `<div class="neighbor">${cell(prev, 'prev', '← 上一篇')}${cell(next, 'next', '下一篇 →')}</div>`;
  }

  const backLinks = [
    `<a href="${rootLink}">← 返回检索首页</a>`,
    depth > 0 ? `<a href="${'../'.repeat(depth)}README.html">总目录</a>` : ''
  ].filter(Boolean).join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%23fff'/%3E%3Cpath d='M7 35 58 32 56 50 5 53Z' fill='%23ffd600'/%3E%3Cpath d='M18 18.5 37 7H40V48.5C40 52 42 53 48 53.5V57H18V53.5C25 53 27 52 27 48.5V21C27 19.3 26 19 24.5 19.6L19.5 21.8Z' fill='%23000'/%3E%3C/svg%3E">
<title>${esc(title)} · 人生第一次</title>
<style>${CSS}</style>
</head>
<body${isArticle ? ' data-article' : ''}>
<header class="topbar">
  <div class="topbar-in">
    <a class="brand" href="${rootLink}"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 64 64" width="32" height="32"><rect width="64" height="64" rx="12" fill="#fff"/><path d="M7 35 58 32 56 50 5 53Z" fill="#ffd600"/><path d="M18 18.5 37 7H40V48.5C40 52 42 53 48 53.5V57H18V53.5C25 53 27 52 27 48.5V21C27 19.3 26 19 24.5 19.6L19.5 21.8Z" fill="#000"/></svg></span><strong>人生第一次</strong></a>
    <a class="home" href="${rootLink}">检索全部条目</a>
  </div>
</header>

<div class="page">
  <nav class="crumbs"><a href="${rootLink}">检索首页</a> · <a href="${rootLink.replace(/index\.html$/, 'README.html')}">总目录</a>${isArticle ? ` · <a href="${rootLink}?domain=${encodeURIComponent(meta.domain)}">${esc(meta.domain)}</a>` : ''}</nav>
  <h1 class="post-title">${esc(title)}</h1>
  ${chips.length ? `<div class="meta-chips">${chips.join('')}</div>` : ''}
  ${toc}
  <main class="content">
${html}
  </main>
  ${isArticle && extLinks.length ? `<div class="ext-box"><h2>本主题拓展阅读</h2>${extLinks.map((l) => `<a href="${encodeURI(l.href)}">${esc(l.type)} →</a>`).join('')}</div>` : ''}
  ${neighborHtml}
  <div class="back-row">${backLinks}</div>
</div>

<footer class="site">
  <div class="footer-in">
    <span>文字内容 CC BY 4.0 · 图片来自 Unsplash（<a href="${'../'.repeat(depth)}assets/CREDITS.html">来源与许可</a>）</span>
    <span>内容不构成医疗、法律、投资建议 · 办事前以官方最新公告为准</span>
    <div class="sf-icons">
      <a class="ficon ficon-github" href="https://github.com/shangtianqiang" target="_blank" rel="noopener" title="GitHub 主页" aria-label="GitHub 主页"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" fill="#000"/></svg></a>
      <button type="button" class="ficon ficon-wechat" data-qr-open title="微信公众号「大话数据分析」" aria-label="微信公众号「大话数据分析」，查看二维码"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" fill="#fff"/></svg></button>
      <a class="ficon ficon-zhihu" href="https://www.zhihu.com/people/xin-cheng-jiu-meng-98" target="_blank" rel="noopener" title="知乎" aria-label="知乎"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="17" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="bold" fill="#fff">知</text></svg></a>
      <a class="ficon ficon-toutiao" href="https://www.toutiao.com/c/user/token/CidmU1H4ss1W9QdaCOWs2Onqcj3vTwYopWsYCs9hGsj-WqFWg9CgFI0aSQo8AAAAAAAAAAAAAFEQGlSQiqvJvjnsBF5iBWCfTSj1Nw4EJGYflBPWTmfcT3GaSQ1thL6-PoANL-4DalXsEKr1nw4Yw8WD6gQiAQORP_Mq/?source=mine_profile&amp;log_from=487b6e835859a_1793002012983" target="_blank" rel="noopener" title="今日头条" aria-label="今日头条"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="17" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="bold" fill="#fff">头</text></svg></a>
      <a class="ficon ficon-xhs" href="https://www.xiaohongshu.com/user/profile/609ff36a0000000001007360?m_source=mengfanwetab" target="_blank" rel="noopener" title="小红书" aria-label="小红书"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="17" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="bold" fill="#fff">红</text></svg></a>
      <a class="ficon ficon-csdn" href="https://blog.csdn.net/weixin_42684533?type=blog" target="_blank" rel="noopener" title="CSDN" aria-label="CSDN"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M4.693 13.638c-.497.568-1.363.63-1.712.63-.648 0-1.144-.164-1.474-.488-.313-.307-.478-.76-.489-1.346-.025-1.358.744-2.762 2.074-2.762.635 0 1.124.455 1.311.644a.337.337 0 0 0 .282.099.38.38 0 0 0 .241-.159c.068-.087.135-.237.138-.401s-.057-.344-.243-.49a2.642 2.642 0 0 0-1.668-.591c-.819 0-1.627.376-2.218 1.033-.621.691-.953 1.63-.935 2.646.015.815.282 1.5.773 1.982.528.518 1.3.791 2.235.791 1.097 0 1.776-.325 2.154-.597a.584.584 0 0 0 .24-.456.702.702 0 0 0-.208-.497c-.23-.248-.448-.101-.503-.037ZM9.663 11.488a7.471 7.471 0 0 0-.698-.248c-.157-.048-.309-.091-.45-.131-.922-.26-1.027-.5-1.017-.68.022-.363.515-.853 1.352-.792.607.045 1.015.509 1.205.781.149.214.371.135.434.095a.602.602 0 0 0 .309-.514.626.626 0 0 0-.209-.488 2.654 2.654 0 0 0-3.347-.273c-.456.323-.744.772-.77 1.202-.064 1.061 1.015 1.366 1.803 1.588.214.061.429.127.667.202 1.14.357 1.173.717 1.092 1.267-.082.556-.696.834-1.685.761-1.029-.076-1.464-.61-1.612-.901-.05-.098-.205-.248-.413-.156-.514.229-.473.731-.26.993.339.416 1.15 1.035 2.667 1.035 1.734 0 2.255-.875 2.378-1.64.092-.572-.022-1.028-.348-1.396-.236-.267-.592-.495-1.101-.706ZM16.44 9.323c-.598-.431-1.393-.61-2.36-.532-.712.058-1.274.243-1.335.263l-.006.002a.437.437 0 0 0-.297.379l-.47 5.201a.337.337 0 0 0 .247.35l.072.02.066.018.086.021a7.914 7.914 0 0 0 1.64.183c.972 0 1.765-.23 2.36-.684.764-.583 1.141-1.5 1.118-2.725-.021-1.135-.398-1.974-1.121-2.495Zm-.662 4.461c-.836.639-2.09.562-2.677.481a.128.128 0 0 1-.109-.137l.397-4.248a.113.113 0 0 1 .086-.1c.999-.241 1.777-.168 2.312.218.189.137.348.331.471.568.176.339.277.765.286 1.234.017.916-.24 1.583-.765 1.984ZM23.967 10.41a1.92 1.92 0 0 0-.432-.919c-.399-.465-1.029-.689-1.848-.689-.734 0-1.372.228-1.947.799.007-.086.019-.159.018-.223s-.017-.116-.066-.163c-.048-.045-.077-.067-.127-.077-.05-.01-.122-.008-.256-.006a.587.587 0 0 0-.589.54s-.325 3.874-.428 5.165a.308.308 0 0 0 .073.228.36.36 0 0 0 .26.131h.387a.224.224 0 0 0 .226-.205l.273-2.929.014-.147a1.902 1.902 0 0 1 .082-.412c.014-.045.03-.092.047-.14.245-.694.803-1.72 1.971-1.694.84.018 1.449.455 1.385 1.114-.101 1.034-.266 3.1-.358 4.14-.019.209.182.273.252.273h.304a.442.442 0 0 0 .444-.404s.185-2.127.294-3.352l.048-.532a1.959 1.959 0 0 0-.026-.5Z" fill="#fff"/></svg></a>
    </div>
  </div>
  <dialog class="sf-qr" aria-label="微信公众号二维码">
    <form method="dialog"><button aria-label="关闭">&times;</button></form>
    <img src="${'../'.repeat(depth)}assets/wechat-qrcode.jpg" loading="lazy" alt="微信公众号「大话数据分析」二维码" width="220" height="220">
    <p>微信扫码关注「大话数据分析」<small>数据 · 分析 · AI 实战</small></p>
  </dialog>
  <script>
  (function(){
    var f = document.querySelector('footer'), d = f.querySelector('.sf-qr');
    f.querySelector('[data-qr-open]').onclick = function(){ d.showModal(); };
    d.onclick = function(e){ if (e.target === d) d.close(); };
  })();
  </script>
</footer>
</body>
</html>
`;
}

let written = 0;
for (const page of pages) {
  const { html, headings, title } = renderMarkdown(page.text);
  const depth = page.relativePath.split('/').length - 1;
  const out = buildPage(page, html, headings, title, depth, page.isArticle ? (extMap.get(String(page.fm.id)) || []) : []);
  const outPath = page.file.replace(/\.md$/, '.html');
  await writeFile(outPath, out, 'utf8');
  written += 1;
}

console.log(`站点已生成：${written} 个 HTML 页面（其中文章 ${articles.length} 篇）。`);
