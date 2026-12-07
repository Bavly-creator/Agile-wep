/**
 * FocusPulse - Pulse AI routes, mounted at /api/ai. Uses Google Gemini.
 * The API key stays on the server (server/.env); the browser never sees it.
 *
 *   POST   /chat            { message, mode, sources: [{ id?, title, kind, text }], courseName?, history? } -> text/event-stream
 *   POST   /upload          multipart "file" (.txt .md .json .csv .docx .pdf), courseId?, kind?            -> { document }
 *   POST   /generate        { type: summary|quiz|flashcards, summaryType?, sources, courseName? }           -> { content } | { quiz } | { flashcards }
 *   DELETE /documents/:id   removes the server's copy of an uploaded file
 * "sources" is a course library: every lecture, sheet and reference of one course (or a single lecture).
 * The older single-lecture fields (documentId, documentText, documentTitle) still work.
 */
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const multer = require('multer');
const mammoth = require('mammoth');
const db = require('./db');
const auth = require('./auth');

const router = express.Router();
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAX_DOC_CHARS = 120000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

const apiKey = () => (process.env.GEMINI_API_KEY || '').trim();
const model = () => (process.env.GEMINI_MODEL || 'gemini-3-flash-preview').trim();
// Tried in order when the main model is busy (Google answers 503/500) or out of quota (429).
const fallbackModels = () => (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-flash-latest')
  .split(',').map(name => name.trim()).filter(Boolean);
const RETRYABLE = new Set([429, 500, 503, 504]);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function requireKey(req, res, next) {
  if (!apiKey()) return res.status(503).json({ error: 'Pulse AI is not set up on this server: add GEMINI_API_KEY to server/.env and restart.' });
  next();
}

// A Gemini call. If the model is busy it retries once, then tries the fallback models.
// Errors become short messages a student can act on; the details go to the server log.
async function gemini(body, { stream = false, signal } = {}) {
  const models = [...new Set([model(), ...fallbackModels()])];
  let lastStatus = 0;
  let lastDetail = '';
  for (const name of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const url = `${API}/${encodeURIComponent(name)}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
      // A busy model can hang for minutes; give up on it after 45 s and move on.
      const timeout = AbortSignal.timeout(45000);
      let response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey() },
          body: JSON.stringify(body),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout
        });
      } catch (error) {
        if (signal?.aborted) throw error; // the student left the page: stop here
        lastStatus = 504;
        lastDetail = timeout.aborted ? 'timed out' : error.message;
        console.error(`[ai] Gemini ${name}: ${lastDetail}`);
        break; // try the next model
      }
      if (response.ok) return response;
      lastStatus = response.status;
      lastDetail = (await response.json().catch(() => ({}))).error?.message || 'no details';
      console.error(`[ai] Gemini ${name} ${lastStatus}: ${lastDetail}`);
      if (!RETRYABLE.has(lastStatus)) break;      // a bad request will not get better by retrying
      if (attempt === 0 && lastStatus !== 429) await wait(1200); // busy: one quick retry on the same model
      else break;
    }
    // Busy, out of quota or not offered to this key (404): try the next model. Anything else is final.
    if (!RETRYABLE.has(lastStatus) && lastStatus !== 404) break;
  }
  const keyProblem = lastStatus === 401 || lastStatus === 403 || /api key/i.test(lastDetail);
  const error = new Error(
    keyProblem ? 'Pulse AI could not use the Gemini key on the server. Check GEMINI_API_KEY in server/.env.'
      : lastStatus === 429 ? 'Pulse AI has reached its Gemini usage limit for now. Try again in a minute.'
      : RETRYABLE.has(lastStatus) ? 'Gemini is very busy right now. Please try again in a minute.'
      : 'Pulse AI could not get an answer from Gemini. Try again shortly.'
  );
  error.status = lastStatus === 429 ? 429 : RETRYABLE.has(lastStatus) ? 503 : 502;
  throw error;
}

const textOf = json => (json?.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('');

// The lecture to ground answers in: one uploaded to this server, or the text the page sends along.
function findLecture(body) {
  const stored = db.getDocument(body?.documentId);
  if (stored?.text) return { title: stored.title, text: stored.text };
  const text = typeof body?.documentText === 'string' ? body.documentText.slice(0, MAX_DOC_CHARS).trim() : '';
  return text ? { title: String(body.documentTitle || 'Lecture').slice(0, 200), text } : null;
}

// ---- Course library: every lecture, sheet and reference file of one course ----
const KINDS = { lecture: 'lecture', sheet: 'sheet', reference: 'reference file' };
const MAX_SOURCES = 60;
// About 50,000 tokens. Smaller libraries go to Gemini whole; bigger ones are cut down to the parts
// that match the question, so each question stays fast and inside the free Gemini limits.
const LIBRARY_BUDGET = 200000;
const STOP_WORDS = new Set(('the and for are but not you your with this that from what which when where how why who does did was were '
  + 'has have had can could should would will about into than then them they their there these those its also just like more most '
  + 'some such only other over under very much many each any all our out use used using between explain tell give show please lecture slide slides')
  .split(' '));

const kindOf = value => (Object.prototype.hasOwnProperty.call(KINDS, value) ? value : 'lecture');

// The documents the page sends: { id, title, kind, text }. A copy kept on this server wins over the page's text.
function collectSources(body) {
  const docs = [];
  const list = Array.isArray(body?.sources) ? body.sources.slice(0, MAX_SOURCES) : [];
  for (const source of list) {
    if (!source || typeof source !== 'object') continue;
    const stored = db.getDocument(source.id);
    const text = (stored?.text || (typeof source.text === 'string' ? source.text.slice(0, MAX_DOC_CHARS) : '')).trim();
    if (!text) continue;
    docs.push({
      title: String(stored?.title || source.title || `Document ${docs.length + 1}`).replace(/\s+/g, ' ').slice(0, 120),
      kind: kindOf(source.kind || stored?.kind),
      text
    });
  }
  if (!docs.length) {
    const single = findLecture(body); // older pages send one lecture
    if (single) docs.push({ ...single, kind: 'lecture' });
  }
  return docs;
}

const searchWords = text => (String(text).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => !STOP_WORDS.has(word));

// Pieces of about one slide (or 2,500 characters) that keep their [Slide N] marker.
function chunksOf(doc) {
  const chunks = [];
  doc.text.split(/(?=\[Slide \d+\])/).forEach(part => {
    const marker = part.match(/^\[Slide \d+\]/)?.[0];
    for (let start = 0; start < part.length; start += 2500) {
      chunks.push(start === 0 || !marker ? part.slice(start, start + 2500) : `${marker} (continued) ${part.slice(start, start + 2500)}`);
    }
  });
  return chunks;
}

// Fits the library into LIBRARY_BUDGET. With a question, the best-matching pieces are kept;
// without one (a summary or quiz of the whole course), every document gets an equal share.
function fitLibrary(docs, question) {
  const total = docs.reduce((sum, doc) => sum + doc.text.length, 0);
  if (total <= LIBRARY_BUDGET) return { docs, trimmed: false };
  const terms = new Set(searchWords(question));
  if (!terms.size) {
    const share = Math.floor(LIBRARY_BUDGET / docs.length);
    return { docs: docs.map(doc => ({ ...doc, text: doc.text.slice(0, share) })), trimmed: true };
  }
  const pieces = [];
  docs.forEach((doc, docIndex) => chunksOf(doc).forEach((text, pieceIndex) => {
    const words = searchWords(text);
    const hits = words.reduce((sum, word) => sum + (terms.has(word) ? 1 : 0), 0);
    const titleHits = searchWords(doc.title).filter(word => terms.has(word)).length;
    // the first piece of each document (its title and overview) gets a small head start
    pieces.push({ docIndex, pieceIndex, text, score: hits / Math.sqrt(words.length + 1) + titleHits * 0.3 + (pieceIndex === 0 ? 0.05 : 0) });
  }));
  const chosen = [];
  let used = 0;
  [...pieces].sort((a, b) => b.score - a.score).forEach(piece => {
    if (used + piece.text.length > LIBRARY_BUDGET) return;
    chosen.push(piece);
    used += piece.text.length;
  });
  const fitted = docs.map((doc, docIndex) => ({
    ...doc,
    text: chosen.filter(piece => piece.docIndex === docIndex).sort((a, b) => a.pieceIndex - b.pieceIndex).map(piece => piece.text).join('\n[…]\n')
  })).filter(doc => doc.text);
  return { docs: fitted, trimmed: true };
}

// The text block Gemini reads, plus how to cite it.
function libraryMaterial(docs, { courseName = '', question = '' } = {}) {
  if (!docs.length) return null;
  const { docs: fitted, trimmed } = fitLibrary(docs, question);
  const multi = fitted.length > 1;
  const name = courseName ? String(courseName).slice(0, 120) : '';
  const text = fitted.map((doc, index) => multi
    ? `--- SOURCE ${index + 1}: "${doc.title}" (${KINDS[doc.kind]}) ---\n${doc.text}\n--- END OF SOURCE ${index + 1} ---`
    : `--- ${KINDS[doc.kind].toUpperCase()}: ${doc.title} ---\n${doc.text}\n--- END ---`).join('\n\n');
  return {
    multi,
    label: multi ? `the ${name ? `"${name}" ` : ''}course library (${fitted.length} files: lectures, sheets and references)` : `the ${KINDS[fitted[0].kind]} "${fitted[0].title}"`,
    title: multi ? (name ? `${name} course library` : 'Course library') : fitted[0].title,
    cite: multi
      ? 'Cite where each point comes from as [Source title, Slide N] using the exact source title and the [Slide N] markers in that source (for example [Week 3 Networks, Slide 4]), or [Source title] when it has no markers.'
      : 'Cite where each point comes from as [Slide N] using the markers in the material, or the section heading if there are none.',
    note: trimmed ? '\nThe library is large, so only its parts most related to the question are included here (gaps are marked […]). If the answer may be in a part that is not shown, say so.' : '',
    text
  };
}

const BASE_PROMPT = 'You are Pulse AI, the study assistant inside FocusPulse, an app for university students. '
  + 'Be accurate, clear and encouraging. Use short paragraphs, bullet lists and **bold** key terms; Markdown is rendered '
  + '(## and ### headings, lists, `code` and ``` code blocks) but tables are NOT, so never use Markdown tables. Keep answers focused. Never invent facts, sources or citations; if unsure, say so.';

function systemPrompt(mode, material) {
  const block = material ? `\n\n${material.text}` : '';
  if (mode === 'lecture' && material) {
    return `${BASE_PROMPT}\nMode: Lecture. Answer ONLY from ${material.label} below. ${material.cite} If the material does not cover the question, say so plainly instead of answering from general knowledge.${material.note}${block}`;
  }
  if (mode === 'combined' && material) {
    return `${BASE_PROMPT}\nMode: Combined. First answer from ${material.label} below. ${material.cite} Then add wider context or real-world examples under a heading that makes clear it goes beyond the course material.${material.note}${block}`;
  }
  const note = mode === 'lecture' || mode === 'combined'
    ? '\nNo lecture or course library is attached, so answer as a general tutor and mention briefly that adding course materials lets you cite them.' : '';
  return `${BASE_PROMPT}\nMode: General Tutor. Explain with intuition, analogies and small worked examples suited to a student.${note}`;
}

function conversation(history, message) {
  const turns = (Array.isArray(history) ? history : []).slice(-12)
    .filter(turn => turn && typeof turn.text === 'string' && turn.text.trim())
    .map(turn => ({ role: turn.role === 'user' ? 'user' : 'model', parts: [{ text: turn.text.slice(0, 4000) }] }));
  while (turns.length && turns[0].role !== 'user') turns.shift(); // Gemini conversations start with the user
  return [...turns, { role: 'user', parts: [{ text: message }] }];
}

router.post('/chat', requireKey, async (req, res) => {
  const message = String(req.body?.message || '').trim().slice(0, 8000);
  if (!message) return res.status(400).json({ error: 'Type a question first.' });
  // The question plus the student's last turn decide which parts of a large library are sent.
  const lastTurn = Array.isArray(req.body?.history) ? String(req.body.history.at(-1)?.text || '').slice(0, 2000) : '';
  const material = libraryMaterial(collectSources(req.body), { courseName: req.body?.courseName, question: `${message} ${lastTurn}` });
  const body = {
    systemInstruction: { parts: [{ text: systemPrompt(req.body?.mode, material) }] },
    contents: conversation(req.body?.history, message),
    generationConfig: { temperature: 0.6, maxOutputTokens: 4096 }
  };

  const abort = new AbortController();
  res.on('close', () => abort.abort()); // stop paying for an answer nobody is reading
  let upstream;
  try {
    upstream = await gemini(body, { stream: true, signal: abort.signal });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }

  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const send = payload => res.write(`data: ${typeof payload === 'string' ? payload : JSON.stringify(payload)}\n\n`);
  const handleEvent = event => {
    const line = event.split(/\r?\n/).find(item => item.startsWith('data: '));
    if (!line) return;
    const json = JSON.parse(line.slice(6));
    const text = textOf(json);
    if (text) send({ text });
    if (json.promptFeedback?.blockReason) send({ error: 'Pulse AI could not answer that question. Try rephrasing it.' });
  };
  try {
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : events.pop();
      events.forEach(handleEvent);
      if (done) break;
    }
    send('[DONE]');
  } catch (error) {
    if (!abort.signal.aborted) {
      console.error('[ai] Stream failed:', error.message);
      send({ error: 'The answer was cut off. Please try again.' });
    }
  }
  res.end();
});

const TEXT_TYPES = new Set(['.txt', '.md', '.json', '.csv']);

router.post('/upload', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Choose a lecture file to upload.' });
  const extension = path.extname(file.originalname || '').toLowerCase();
  let text = '';
  try {
    if (TEXT_TYPES.has(extension)) {
      text = file.buffer.toString('utf8');
    } else if (extension === '.docx') {
      text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
    } else if (extension === '.pdf') {
      if (!apiKey()) return res.status(503).json({ error: 'Reading PDFs needs Pulse AI: add GEMINI_API_KEY to server/.env and restart.' });
      // Gemini reads the PDF once; the text is kept so later questions are cheap and can cite pages.
      const response = await gemini({
        contents: [{ role: 'user', parts: [
          { inline_data: { mime_type: 'application/pdf', data: file.buffer.toString('base64') } },
          { text: 'Transcribe the readable text of this document. Before the text of each page put a marker on its own line: [Slide 1], [Slide 2], and so on. Keep headings and bullet points. Output only the transcription.' }
        ] }],
        generationConfig: { temperature: 0 }
      });
      text = textOf(await response.json());
    } else {
      return res.status(415).json({ error: 'Use a TXT, Markdown, JSON, CSV, DOCX or PDF file.' });
    }
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('[ai] Could not read upload:', error.message);
    return res.status(422).json({ error: 'This file could not be read. Try saving it as PDF or TXT.' });
  }

  text = text.replace(/\u0000/g, '').trim().slice(0, MAX_DOC_CHARS);
  if (!text) return res.status(422).json({ error: 'No readable text was found in this file.' });
  const slideMarkers = (text.match(/\[Slide \d+\]/g) || []).length;
  const document = {
    id: crypto.randomUUID(),
    title: path.basename(file.originalname, extension).slice(0, 120) || 'Lecture',
    fileName: path.basename(file.originalname).slice(0, 160),
    courseId: String(req.body?.courseId || '').slice(0, 80),
    kind: kindOf(req.body?.kind),
    slideCount: slideMarkers || Math.max(1, Math.round(text.length / 1500)),
    text,
    ownerId: auth.currentSession(req)?.user.id || null, // a guest's file has no owner
    createdAt: new Date().toISOString()
  };
  db.saveDocument(document);
  const { ownerId, ...shown } = document;
  res.status(201).json({ document: shown });
});

// Removing a file from a course library also deletes the server's copy. A signed-in student's
// files can only be deleted by that student; a guest's file by whoever has its (random) id.
router.delete('/documents/:id', (req, res) => {
  const stored = db.getDocument(req.params.id);
  if (!stored) return res.status(204).end();
  if (stored.ownerId && stored.ownerId !== auth.currentSession(req)?.user.id) {
    return res.status(403).json({ error: 'Only the student who uploaded this file can delete it.' });
  }
  db.deleteDocument(req.params.id);
  res.status(204).end();
});

const SUMMARY_STYLES = {
  quick: 'a quick high-yield summary: 5 to 8 bullet points with the most testable ideas',
  detailed: 'detailed study notes with a ### heading for each main topic and bullet points under each',
  exam: 'an exam cheat sheet: key definitions, formulas and common mistakes as short bullet points grouped under ### headings (no tables)'
};

const QUIZ_SCHEMA = {
  type: 'OBJECT',
  properties: { quiz: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    question: { type: 'STRING' }, options: { type: 'ARRAY', items: { type: 'STRING' } },
    correctIndex: { type: 'INTEGER' }, explanation: { type: 'STRING' }, citation: { type: 'STRING' }
  }, required: ['question', 'options', 'correctIndex', 'explanation', 'citation'] } } },
  required: ['quiz']
};

const FLASHCARD_SCHEMA = {
  type: 'OBJECT',
  properties: { flashcards: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    question: { type: 'STRING' }, answer: { type: 'STRING' }, citation: { type: 'STRING' }
  }, required: ['question', 'answer', 'citation'] } } },
  required: ['flashcards']
};

router.post('/generate', requireKey, async (req, res) => {
  const library = libraryMaterial(collectSources(req.body), { courseName: req.body?.courseName });
  if (!library) return res.status(400).json({ error: 'Select a lecture or a course with readable files first.' });
  const type = req.body?.type;
  const material = `${library.multi ? 'Course library' : 'Lecture'} "${library.title}":\n${library.text}`;
  const citeRule = library.multi
    ? 'Cite as [Source title, Slide N] where markers exist.'
    : 'Cite slides as [Slide N] where markers exist.';

  try {
    if (type === 'summary') {
      const style = SUMMARY_STYLES[req.body?.summaryType] || (library.multi
        ? 'an outline of the course: one ### heading per source with its main points as bullets'
        : 'a section-by-section outline of the lecture, one bullet per section with its slide range');
      const response = await gemini({
        systemInstruction: { parts: [{ text: `${BASE_PROMPT}\nWrite only from the material. ${citeRule}` }] },
        contents: [{ role: 'user', parts: [{ text: `${material}\n\nWrite ${style}. Start with a ### heading that names the ${library.multi ? 'course' : 'lecture'}.` }] }],
        generationConfig: { temperature: 0.4 }
      });
      return res.json({ content: textOf(await response.json()) });
    }

    if (type === 'quiz' || type === 'flashcards') {
      const isQuiz = type === 'quiz';
      const response = await gemini({
        systemInstruction: { parts: [{ text: `${BASE_PROMPT}\nBase every item only on the material. ${library.multi
          ? '"citation" names the source title and slide (for example "Week 3 Networks, Slide 4"); spread the items across the different sources.'
          : '"citation" names the slide (for example "Slide 3") or section it comes from.'} Write all fields as plain text with no Markdown (no ** or backticks): they are shown as-is.` }] },
        contents: [{ role: 'user', parts: [{ text: `${material}\n\n${isQuiz
          ? 'Write 5 multiple-choice questions that test understanding, not trivia. Each has exactly 4 options, one correct answer given as correctIndex (0 to 3), and a one-sentence explanation.'
          : 'Write 8 flashcards: a short question on the front and a clear answer of one or two sentences on the back.'}` }] }],
        generationConfig: { temperature: 0.5, responseMimeType: 'application/json', responseSchema: isQuiz ? QUIZ_SCHEMA : FLASHCARD_SCHEMA }
      });
      const parsed = JSON.parse(textOf(await response.json()) || '{}');
      if (isQuiz) {
        const quiz = (parsed.quiz || []).filter(item => Array.isArray(item.options) && item.options.length === 4
          && Number.isInteger(item.correctIndex) && item.correctIndex >= 0 && item.correctIndex < 4);
        if (!quiz.length) throw Object.assign(new Error('Pulse AI could not build a quiz from this material. Try again.'), { status: 502 });
        return res.json({ quiz });
      }
      const flashcards = (parsed.flashcards || []).filter(card => card.question && card.answer);
      if (!flashcards.length) throw Object.assign(new Error('Pulse AI could not build flashcards from this material. Try again.'), { status: 502 });
      return res.json({ flashcards });
    }

    return res.status(400).json({ error: 'Unknown study tool. Use summary, quiz or flashcards.' });
  } catch (error) {
    if (!error.status) console.error('[ai] Generate failed:', error.message);
    return res.status(error.status || 502).json({ error: error.status ? error.message : 'Pulse AI could not create that right now. Try again.' });
  }
});

module.exports = { router };
