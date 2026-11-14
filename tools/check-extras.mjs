// 拓展内容校验：cases/（案例复盘）、comparisons/（对比决策）、cities/（城市对照）、deep/（专题长文）
// 硬错误（退出码 1）：文件名/ID 不合规、关联正文缺失、案例无来源 URL、
//   对比表数字未见于正文、城市数据行缺来源链接、长文字数不足
import { readFile, readdir } from 'node:fs/promises';
import { join, dirname, resolve, relative } from 'node:path';
import { root, parseFrontMatter } from './lib.mjs';

const DIRS = ['cases', 'comparisons', 'cities', 'deep'];

function cjkCount(text) {
  return (text.match(/[\u4e00-\u9fff]/g) || []).length;
}

function numbers(text) {
  return text.match(/\d+(?:\.\d+)?/g) || [];
}

function normalizeArticle(text) {
  return text
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, '')
    .replace(/```[\s\S]*?```/g, ' ');
}

async function articleFor(file, id) {
  // 在 book/ 下找 frontmatter id 匹配的正文
  const bookDir = join(root, 'book');
  const stack = [bookDir];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && entry.name.startsWith(`${id}-`) && entry.name.endsWith('.md')) {
        return { path: full, rel: relative(root, full).replaceAll('\\', '/') };
      }
    }
  }
  return null;
}

const hardErrors = [];
const warnings = [];
const dirCounts = {};
let okCount = 0;

for (const dirName of DIRS) {
  const dir = join(root, dirName);
  let files = [];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  } catch {
    dirCounts[dirName] = 0;
    continue; // 目录尚不存在
  }
  dirCounts[dirName] = files.length;

  for (const file of files) {
    const path = join(dir, file);
    const text = await readFile(path, 'utf8');
    const rel = relative(root, path).replaceAll('\\', '/');

    const idMatch = file.match(/^([A-J]-\d{2})-/);
    if (!idMatch) {
      hardErrors.push(`${rel}: 文件名未以条目 ID 开头`);
      continue;
    }
    const id = idMatch[1];

    // 关联正文存在且 ID 一致
    const article = await articleFor(path, id);
    if (!article) {
      hardErrors.push(`${rel}: 找不到 ID 为 ${id} 的正文`);
      continue;
    }
    const articleText = normalizeArticle(await readFile(article.path, 'utf8'));
    const articleFm = parseFrontMatter(articleText);
    if (articleFm && String(articleFm.id) !== id) {
      hardErrors.push(`${rel}: ID ${id} 与正文 ${articleFm.id} 不一致`);
    }

    if (dirName === 'cases') {
      const caseBlocks = text.split(/^## /m).slice(1).filter((b) => b.startsWith('案例'));
      if (caseBlocks.length === 0) {
        hardErrors.push(`${rel}: 没有「## 案例 N」小节`);
      }
      caseBlocks.forEach((block, i) => {
        if (!/https?:\/\//.test(block)) {
          hardErrors.push(`${rel}: 案例 ${i + 1} 缺少可核实的来源 URL`);
        }
      });
      if (caseBlocks.length < 2) {
        warnings.push(`${rel}: 仅 ${caseBlocks.length} 个案例（目标 2–3 个）`);
      }
    }

    if (dirName === 'comparisons') {
      if (!/^\|.*\|\r?\n\|[ :-]+\|/m.test(text)) {
        hardErrors.push(`${rel}: 缺少对比表格`);
      } else {
        // 对比可能跨条目：数字以文件内所有 book/ 链接正文为准
        const bookLinks = [...text.matchAll(/\]\((\.\.\/book\/[^)]+?\.md)\)/g)].map((m) => m[1]);
        if (bookLinks.length === 0) {
          hardErrors.push(`${rel}: 缺少指向 book/ 正文的链接`);
        } else {
          const articleNums = new Set();
          for (const t of bookLinks) {
            try {
              const t2 = normalizeArticle(await readFile(resolve(dirname(path), t), 'utf8'));
              for (const n of numbers(t2)) articleNums.add(n);
            } catch {
              hardErrors.push(`${rel}: 正文链接读取失败 ${t}`);
            }
          }
          const tableRows = text.split('\n').filter((l) => /^\|/.test(l));
          for (const row of tableRows) {
            for (const num of numbers(row)) {
              if (!articleNums.has(num)) {
                hardErrors.push(`${rel}: 表格数字「${num}」未见于所引正文 —— ${row.trim().slice(0, 40)}`);
              }
            }
          }
        }
      }
    }

    if (dirName === 'cities') {
      const dataRows = text.split('\n').filter((l) => /^\|[^\-|]/.test(l) && !/^\|\s*(城市|地区)/.test(l) && !/^\|[\s\-|]*\|?\s*$/.test(l));
      let missingSource = 0;
      for (const row of dataRows) {
        if (!/https?:\/\//.test(row)) missingSource += 1;
      }
      if (missingSource > 0) {
        hardErrors.push(`${rel}: ${missingSource} 行城市数据缺少来源链接`);
      }
      if (dataRows.length < 5) {
        warnings.push(`${rel}: 城市数据行仅 ${dataRows.length} 行（目标 ≥10）`);
      }
    }

    if (dirName === 'deep') {
      const cjk = cjkCount(text.replace(/^# .+$/m, ''));
      if (cjk < 2000) {
        hardErrors.push(`${rel}: 正文仅 ${cjk} 个汉字（长文要求 ≥2000，目标 2500 以上）`);
      } else if (cjk < 2500) {
        warnings.push(`${rel}: 正文 ${cjk} 个汉字，建议扩充到 2500 以上`);
      }
      const h2 = (text.match(/^## /gm) || []).length;
      if (h2 < 3) {
        hardErrors.push(`${rel}: 长文 H2 小节仅 ${h2} 个（要求 ≥3）`);
      }
    }

    okCount += 1;
  }
}

console.log(`拓展内容校验：${DIRS.map((d) => `${d} ${dirCounts[d] ?? 0} 份`).join('，')}，通过 ${okCount} 份。`);

if (warnings.length) {
  console.warn(`\n警告 ${warnings.length} 条：`);
  for (const w of warnings) console.warn(`- ${w}`);
}

if (hardErrors.length) {
  console.error(`\n拓展内容校验失败，共 ${hardErrors.length} 处硬错误：`);
  for (const e of hardErrors) console.error(`- ${e}`);
  process.exit(1);
}
