// node build-index.mjs <webroot> <markledge-root> <output-json> <md-kurse>
// Offline build: the public LXP trees supply all titles, URLs/IDs and lesson text.
// Markledge supplies parse5 and the editorial AILit glossary and cross-references.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [web, mk, output, mdRepo] = process.argv.slice(2);
assert(web && mk && output && mdRepo && process.argv.length === 6,
  'Usage: node build-index.mjs <webroot> <markledge-root> <output-json> <md-kurse>');
const fromMarkledge = createRequire(resolve(mk, 'package.json'));
const { parseFragment } = fromMarkledge('parse5');
const { parse } = fromMarkledge('acorn');
// Read only literal text/attribution pairs. Never run the dashboard during a build.
function quotePool(prefix) {
  const script=readFileSync(join(web,prefix,'js/multiDashboard.js'),'utf8');
  const program=parse(script,{ecmaVersion:'latest',sourceType:'module'});
  const declaration=program.body.flatMap(n=>n.declarations??[]).find(d=>d.id.name==='QUOTES');
  const pool=declaration?.init?.elements;
  assert(pool?.length>1,'Missing dashboard quote pool');
  const pairs=pool.map(pair=>{
    assert(pair?.type==='ArrayExpression' && pair.elements.length===2);
    return pair.elements.map(item=>{
      assert(item?.type==='Literal' && typeof item.value==='string' && item.value.trim());
      return item.value.trim();
    });
  });
  assert.equal(new Set(pairs.map(([text])=>text)).size,pairs.length,'Duplicate dashboard quote');
  return pairs;
}
const quotes=quotePool('');
assert.deepEqual(quotes,quotePool('ailit'),'Dashboard quote pools differ');
const read = (...parts) => JSON.parse(readFileSync(join(...parts), 'utf8'));
// Read the exact release, never the active (possibly modified) course worktree.
const yaml = fromMarkledge('yaml');
const revision = read(web, 'ailit/lxp-contract.json').package.revision;
const hash = /^ailit-web-\d{8}-([0-9a-f]{7,40})$/.exec(revision)?.[1];
assert(hash,'Missing course revision: '+revision);
const git = (...args) => execFileSync('git',['-C',mdRepo,...args],{encoding:'utf8'});
const commit = git('rev-parse','--verify',hash+'^{commit}').trim();
const domains = new Map([['understand','Verstehen'],['apply','Anwenden'],['evaluate','Bewerten']]);
function sourceDomain(key, title){
  assert(/^Kurs\/\d\d-[^/]+\/\d\d-[^/]+\/\d\d-[^/]+\.md$/.test(key),key);
  const file='AP1/AILit-Grundschulung/'+key.slice(5);
  const header = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(git('show',commit+':'+file));
  assert(header,'Missing metadata: '+file);
  const meta = yaml.parse(header[1]);
  assert.equal(clean(meta['schema:name']),title,'Title mismatch: '+file);
  const domain = domains.get(meta['ml:learningDomain']);
  assert(domain,'Unknown ml:learningDomain in '+file);
  return domain;
}
const project = join(mk, 'deliverables/AILit-Grundschulung-Neukonzeption');
const glossary = read(project, 'Collect/AILit-Glossar.json');
const mapping = read(project, 'Archiv/Entwurfsstand-2026-11-28/Map/Glossar-Lernziele.json');
const catalog = {}, lessons = [], gloss = [];
const byTarget = new Map(), byUnit = new Map();

const clean = str => str.replace(/[\u00ad\u200b\uFEFF]/gu, '').replace(/\s+/gu, ' ').trim();
const skipTags = new Set(['script', 'style', 'svg', 'iframe', 'template', 'noscript', 'form', 'button']);
const breaks = new Set(['p', 'div', 'br', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'blockquote', 'tr', 'figcaption', 'figure']);
function paragraphs(html) {
  if (!html) return [];
  function walk({ nodeName, value, attrs, childNodes }) {
    if (nodeName === '#text') return value.replace(/\s+/gu, ' ');
    if (skipTags.has(nodeName) || attrs?.some(a => a.name === 'hidden' ||
      (a.name === 'aria-hidden' && a.value === 'true'))) return '';
    const body = childNodes?.map(walk).join('') || '';
    if (nodeName === 'td' || nodeName === 'th') return body + ' ';
    return breaks.has(nodeName) ? '\n' + body + '\n' : body;
  }
  return walk(parseFragment(html)).split('\n').map(clean).filter(Boolean);
}
const text = html => paragraphs(html).join(' ');
const visible = x => x._isAvailable !== false && x._isVisible !== false &&
  !x._isHidden && !x._assessment?._isEnabled;
const omitTitle = /^(?:Zusatzfragen|Faktencheck|Quellen|Literaturverzeichnis|Material und Quellen|Quiz|Übung(?:saufgabe)?|Reflexionsaufgabe|Reflexionsfrage|Musterlösung|Feedback)(?:$|[\s:])/i;
const readable = x => visible(x) && !omitTitle.test(text(x.title)) && !omitTitle.test(text(x.displayTitle));

// Explicit allowlist, including the fields of each allowed component. A block can
// contain both a lesson and an assessment: never walk arbitrary child fields.
const itemTypes = new Set(['accordion', 'narrative', 'hotgraphic', 'markledgeNarrativeCaption']);
const components = new Set([...itemTypes, 'text', 'graphic', 'markledgeResources', 'markledgeMediaCaption']);
function readBlock(page, article, block, children) {
  const content = children.filter(x => components.has(x._component) && readable(x));
  if (!content.length && !children.every(c => c._component === 'blank')) return;
  const heading = text(block.displayTitle) || text(article.displayTitle) ||
    text(content.find(x => x.displayTitle)?.displayTitle) || page.title;
  const lines = paragraphs(block.body);
  for (const c of content) {
    lines.push(text(c.displayTitle), ...paragraphs(c.body));
    if (itemTypes.has(c._component)) {
      for (const item of c._items.filter(visible)) {
        lines.push(text(item.title), ...paragraphs(item.body), text(item._markledgeCaption));
      }
    } else if (c._component === 'graphic') {
      lines.push(text(c._markledgeCaption), text(c._graphic?.alt));
    } else if (c._component === 'markledgeMediaCaption') {
      lines.push(text(c._markledgeMediaCaption));
      if (c._transcript?._inlineTranscript) lines.push(...paragraphs(c._transcript.inlineTranscriptBody));
    }
  }
  const body = lines.filter((s, i) => s && s !== heading && s !== lines[i - 1]);
  if (body.length) return [heading, ...body];
}

function unique(map, key, value) {
  assert(key && !map.has(key), 'Missing or duplicate ID: ' + key);
  map.set(key, value);
}
function readCourse(root, sco, f, m, c) {
  const { id, label, source: { language } } = sco;
  assert.match(id, /^sco-[a-f0-9]{32}$/);
  assert.match(language, /^[a-z]{2}(?:-[A-Z]{2})?$/);
  const dir = join(root, 'scos', id, 'course', language);
  const ids = new Map();
  function rows(file) {
    const data = read(dir, file + '.json');
    for (const row of data) unique(ids, row._id, file);
    return data.filter(visible);
  }
  const objects = rows('contentObjects');
  const children = file => Map.groupBy(rows(file), x => x._parentId);
  const articles = children('articles'), blocks = children('blocks'), parts = children('components');
  const menus = objects.filter(o=>o._type==='menu').map(o=>({
    id:o._id, parentId:o._parentId, title:text(o.displayTitle || o.title)
  }));
  const pages = [];
  for (const obj of objects.filter(x => x._type === 'page')) {
    if (obj._parentId !== 'course' && !objects.some(menu => menu._id === obj._parentId)) continue;
    const page = { id: obj._id, parentId:obj._parentId, title: text(obj.displayTitle || obj.title) };
    assert(page.title, id + ': empty page title');
    const lesson = { f, m, c, p: pages.length, sections: [], blocks: [] };
    for (const article of articles.get(page.id) || []) {
      if (!readable(article)) continue;
      for (const block of blocks.get(article._id) || []) {
        if (!readable(block)) continue;
        const section = readBlock(page, article, block, parts.get(block._id) || []);
        if (section) {
          lesson.sections.push(section);
          lesson.blocks.push(block._id); // Native Adapt ID, scoped to this SCO.
        }
      }
    }
    assert(lesson.sections.length, 'No lesson text: ' + page.title);
    unique(byTarget, id + '/' + page.id, lessons.length);
    if (f === 'ailit') {
      // Match the editorial unit by its authored coordinates, not by SCO order.
      // Only the validated domain, not the source path or Markdown, goes to the UI.
      const key = obj._markledgeMenuContent?._sourceKey;
      const coords = /^Kurs\/(0[1-4])-[^/]+\/(\d\d)-[^/]+\/(\d\d)-[^/]+\.md$/.exec(key);
      assert(coords, 'Missing AILit unit ID: ' + page.title);
      page.domain=sourceDomain(key,page.title);
      const [, mod, course, unit] = coords;
      unique(byUnit, 'UKGS'[Number(mod) - 1] + '/' + course + '-' + unit, lessons.length);
    } else {
      const parent = menus.find(menu => menu.id === page.parentId);
      const domain = /^[ABC]\s*[-–]\s*(Verstehen|Anwenden|Bewerten)$/.exec(parent?.title)?.[1];
      assert(domain,'Unrecognized DigComp domain: '+page.title);
      page.domain = domain;
    }
    pages.push(page);
    lessons.push(lesson);
  }
  assert(pages.length, 'No visible pages: ' + id);
  // Only release paths that can be reconstructed up to this course root.
  const parents = new Map(menus.map(menu=>[menu.id,menu.parentId]));
  for(const node of [...menus,...pages]){
    assert(node.title && node.id && node.parentId, 'Incomplete entry: '+id);
    const seen = new Set([node.id]);
    for(let parent=node.parentId;parent!=='course';parent=parents.get(parent)){
      assert(parents.has(parent) && !seen.has(parent), 'Invalid course hierarchy: '+id);
      seen.add(parent);
    }
  }
  return { id, title: text(label), menus, pages };
}

for (const [f, root, framework] of [['digcomp', web, 'fw-digcomp-22'], ['ailit', join(web, 'ailit'), 'fw-ailit-2026']]) {
  const contract = read(root, 'lxp-contract.json');
  const selected = row => row.frameworkId === framework;
  const scos = contract.scos.filter(s => selected(s) && s.role === 'learning');
  catalog[f] = contract.modules.filter(selected).map((mod, m) => {
    const courses = scos.filter(s => s.moduleId === mod.id).map((s, c) => readCourse(root, s, f, m, c));
    assert(courses.length, 'No learning SCOs: ' + mod.id);
    return { id:mod.id, title: text(mod.label), courses };
  });
  assert.equal(catalog[f].flatMap(m => m.courses).length, scos.length);
  if (f === 'digcomp') {
    for (const { term, definition, targets } of contract.glossary.filter(selected)) {
      const refs = targets.map(t => byTarget.get(t.scoId + '/' + t.contentId));
      assert(term && definition && refs.every(Number.isInteger), 'Invalid DigComp glossary entry: ' + term);
      gloss.push({ f, term, definition, refs });
    }
  }
}

const refsByTerm = new Map();
for (const { id } of glossary.eintraege) unique(refsByTerm, id, []);
for (const { id, begriffe } of mapping.einheiten) {
  const lesson = byUnit.get(id);
  assert(Number.isInteger(lesson), 'Unresolved or duplicate AILit unit: ' + id);
  byUnit.delete(id);
  for (const key of new Set(begriffe)) {
    assert(refsByTerm.has(key), 'Unknown AILit glossary term: ' + key);
    refsByTerm.get(key).push(lesson);
  }
}
assert.equal(byUnit.size, 0, 'Unmapped AILit lessons');
for (const { id, begriff: term, definition, druckseite, pdfSeite, quellenwortlaut } of glossary.eintraege) {
  assert(term && definition && druckseite && pdfSeite && typeof quellenwortlaut === 'string', id);
  gloss.push({ f: 'ailit', term, definition, refs: refsByTerm.get(id), druckseite, pdfSeite, quellenwortlaut });
}

// Release checks: refuse to silently publish a partial index.
for (const [f, nCourses, nLessons, nTerms] of [['digcomp', 14, 50, 451], ['ailit', 19, 57, 41]]) {
  assert.equal(catalog[f].flatMap(m => m.courses).length, nCourses, f + ' courses');
  assert.equal(lessons.filter(l => l.f === f).length, nLessons, f + ' lessons');
  assert.equal(gloss.filter(g => g.f === f).length, nTerms, f + ' glossary');
}
const source = glossary.quelle;
assert(source.titel && source.rights.bearbeitungshinweis);
for (const url of [source.url, source.rights.lizenzUrl]) assert.equal(new URL(url).protocol, 'https:');
const json = JSON.stringify({ catalog, quotes, lessons, gloss, source }).replaceAll('<', '\\u003c');
writeFileSync(output, json);
console.log('Lessons:', lessons.length, 'blocks:', lessons.reduce((n, l) => n + l.blocks.length, 0),
  'terms:', gloss.length, 'bytes:', Buffer.byteLength(json));
