import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
const html = readFileSync('index.html', 'utf8'), css = readFileSync('style.css', 'utf8');
const js = readdirSync('js').map(f => readFileSync('js/' + f, 'utf8')).join('\n');
const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('resume facts are in the static HTML, readable without JavaScript', () => {
  for (const s of ['Shreyash Mishra', 'Caudal AI', 'Software Engineer Fellow', 'TerminalBench-2', 'Harbor', 'Novas Arc', 'Software Engineer Intern', 'Hyderabad',
    'July 2026', 'Aug 2026', 'Sep 2025', 'Dec 2025', '100%', 'zero-downtime', 'Distributed LLM Inference Network', 'Internship Discovery Pipeline', 'ML Compute Marketplace',
    '27-node', '22 skill groups', 'ZeroMQ', 'Spring Boot', 'FastAPI', 'PostgreSQL', 'MongoDB', 'Redis', 'Kafka', '200+', 'AWS Solutions Architect', 'Kubernetes Administrator (CKA) course',
    'University of Virginia', 'Bennett University', '2028']) assert.ok(text.includes(s), s);
});
test('no phone number is published', () => assert.ok(!/tel:|(?<!\d)[6-9]\d{4}\s?\d{5}(?!\d)/.test(html + js)));
test('skills with no evidence are listed, not shown as empty table rows', () => {
  for (const [row] of html.match(/<table[\s\S]*<\/table>/)[0].matchAll(/<tr\b[\s\S]*?<\/tr>/g)) if (/<td\b/.test(row)) assert.ok(/used|certified|course completed/.test(row), row.slice(0, 120));
});
test('404 page works from any depth', () => { const h = readFileSync('404.html', 'utf8'); assert.ok(!/(?:src|href)="(?!\/|https:|data:)/.test(h)); });
test('no regex lookbehind (breaks Safari before 16.4)', () => assert.ok(!/\(\?<[!=]/.test(js)));
test('links: real targets, safe new tabs, no placeholder', () => {
  for (const u of ['https://llm.shreyash.engineer/', 'https://dcm.shreyash.engineer/', 'https://github.com/shre0079/n8n-Internship-Search-Automation', 'certmetrics.com', 'mailto:shreyashshree0079@gmail.com', 'linkedin.com/in/smish9', 'assets/Shreyash_Mishra_Resume.pdf']) assert.ok(html.includes(u), u);
  for (const [a] of html.matchAll(/<a\b[^>]*>/g)) { assert.ok(!/href="#?"/.test(a), a); if (/_blank/.test(a)) assert.match(a, /noopener/); }
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), id);
});
test('CKA is presented as a Coursera course, never as a certification', () => {
  assert.ok(!/CKA certified|Certified Kubernetes|Pearson/i.test(html + js));
  assert.match(html, /class="sub">AWS Certified Solutions Architect\. Completed CKA \(Kubernetes administrator\) coursework on Coursera\./);
  assert.match(html, /<th scope="row">Kubernetes <span class="cert-note">CKA course completed</);
  assert.match(html, /<li><b>Kubernetes Administrator \(CKA\) course<\/b><span>Coursera<\/span>.*131ECNX03C02/);
});
test('no frameworks, no third-party requests, local files exist', () => {
  assert.ok(!/<script[^>]+src="https?:|<link[^>]+rel="(stylesheet|preconnect)"[^>]+https?:/.test(html)); assert.ok(!/url\(["']?https?:|@import/.test(css)); assert.ok(!/from ['"]https?:|\bfetch\(/.test(js));
  for (const [, f] of html.matchAll(/(?:src|href)="((?:assets|js)\/[^"]+|style\.css|script\.js)"/g)) assert.ok(existsSync(f), f);
});
test('page weight budget: under 110 KB of code, 260 KB of font and photo', () => {
  const code = Buffer.byteLength(html + css + js); assert.ok(code < 110_000, `raw ${code}`);
  assert.ok(statSync('assets/archivo.woff2').size + statSync('assets/shreyash.webp').size < 260_000);
});
test('metadata points at the real domain and the og image exists', () => {
  assert.match(html, /rel="canonical" href="https:\/\/shreyash\.engineer\/"/); assert.match(html, /og:image" content="https:\/\/shreyash\.engineer\/assets\/og\.png"/); assert.ok(existsSync('assets/og.png'));
  JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)[1]);
});
test('untrusted text never becomes markup', () => assert.ok(!/insertAdjacentHTML|document\.write|\beval\(/.test(js)));
test('motion can be turned off', () => assert.match(css, /prefers-reduced-motion/));
test('Novas Arc work names AWS and Docker, matching the skills table', () => assert.ok(text.includes('Architected AWS CI/CD pipelines using Docker, automating build and test workflows and reducing manual deployment effort by 100%.')));
test('Novas Arc work names EC2', () => assert.ok(text.includes('Optimized resource allocation by right-sizing EC2 instances and other resources, resulting in measurable monthly cost savings.')));
