import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TEMPLATES, listTemplates, nextStep } from './templates/index.js';
import { analyzeContract, normalizeClauses } from './engine/analysis.js';
import { explainClause } from './engine/knowledge.js';
import { presetAlternatives } from './engine/negotiation.js';
import { splitClauses } from './engine/review.js';
import { pdfBuffer, docxBuffer } from './export.js';
import { askJSON, llmStatus, SYSTEM } from './llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const safeName = (s = 'contract') => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'contract';
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

app.get('/api/health', (_req, res) => res.json({ ok: true, llm: llmStatus() }));
app.get('/api/templates', (_req, res) => res.json(listTemplates()));

// Adaptive interview: send answers so far, get the next relevant question + live checks
app.post('/api/interview/next', (req, res) => {
  const { type, answers = {}, skipped = [] } = req.body || {};
  const step = nextStep(type, answers, skipped);
  if (!step) return bad(res, 'Unknown contract type');
  res.json(step);
});

// Generate contract + analysis
app.post('/api/generate', (req, res) => {
  const { type, answers = {}, skipped = [] } = req.body || {};
  const t = TEMPLATES[type];
  if (!t) return bad(res, 'Unknown contract type');
  const clauses = t.build(answers);
  const analysis = analyzeContract(clauses, { type });
  const parties = t.partyFields.map((f, i) => ({ role: t.roles[i], name: answers[f] || '' }));
  const missingInfo = t.questions.filter((q) => skipped.includes(q.id)).map((q) => q.label);
  res.json({ type, title: t.title, parties, clauses: normalizeClauses(clauses), analysis, missingInfo, warnings: t.check(answers) });
});

// Re-run analysis after edits
app.post('/api/analyze', (req, res) => {
  const { clauses, type = 'general' } = req.body || {};
  if (!Array.isArray(clauses) || !clauses.length) return bad(res, 'clauses[] required');
  res.json(analyzeContract(clauses, { type }));
});

// Review an existing contract (paste text)
app.post('/api/review', (req, res) => {
  const { text, type = 'general' } = req.body || {};
  if (!text || text.trim().length < 40) return bad(res, 'Please paste at least a few sentences of contract text.');
  const clauses = splitClauses(text);
  res.json({ type, title: 'Uploaded contract', clauses: normalizeClauses(clauses), analysis: analyzeContract(clauses, { type }) });
});

// Legal translator (LLM-enhanced when configured)
app.post('/api/explain', async (req, res) => {
  const { clause } = req.body || {};
  if (!clause?.text) return bad(res, 'clause required');
  const base = explainClause(normalizeClauses([clause])[0]);
  const ai = await askJSON(SYSTEM, `Explain this clause for a non-lawyer in two short parts. Return {"means": "...", "wrong": "..."} where means = what it means for the reader and wrong = what could go wrong.\n\nTitle: ${clause.title}\nText: ${clause.text}`);
  if (ai?.means && ai?.wrong) return res.json({ means: String(ai.means), wrong: String(ai.wrong), source: 'ai' });
  res.json({ ...base, source: 'preset' });
});

// Negotiation copilot
app.post('/api/negotiate', async (req, res) => {
  const { clause, side = 'provider' } = req.body || {};
  if (!clause?.text) return bad(res, 'clause required');
  const [c] = normalizeClauses([clause]);
  const ai = await askJSON(
    SYSTEM,
    `Write 3 alternative wordings of this contract clause for negotiation: one balanced, one protecting the ${side === 'payer' ? 'paying party' : 'party providing the work'}, one mutually beneficial. Keep every fact (names, amounts, dates) from the original unless the alternative needs a change. Return {"alternatives":[{"label":"...","why":"one sentence","text":"..."}]}.\n\nTitle: ${c.title}\nText: ${c.text}`,
  );
  if (Array.isArray(ai?.alternatives) && ai.alternatives.length)
    return res.json({ source: 'ai', alternatives: ai.alternatives.slice(0, 3).map((a) => ({ label: String(a.label), why: String(a.why || ''), text: String(a.text) })) });
  res.json({ source: 'preset', alternatives: presetAlternatives(c.category, side) });
});

// Export
app.post('/api/export/:fmt', async (req, res) => {
  const { title = 'Contract', clauses, parties,signatures } = req.body || {};
  if (!Array.isArray(clauses) || !clauses.length) return bad(res, 'clauses[] required');
  try {
    if (req.params.fmt === 'pdf') {
      const buf = await pdfBuffer({ title, clauses, parties,signatures });
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${safeName(title)}.pdf"` }).send(buf);
    } else if (req.params.fmt === 'docx') {
      const buf = await docxBuffer({ title, clauses, parties,signatures });
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${safeName(title)}.docx"` }).send(buf);
    } else bad(res, 'format must be pdf or docx');
  } catch (e) {
    console.error(e);
    bad(res, 'Export failed', 500);
  }
});

// Serve built client in production
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const PORT = process.env.PORT || 5174;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => console.log(`ClauseCraft API on http://localhost:${PORT}  (LLM: ${llmStatus().provider || 'off - rule-based mode'})`));
}
