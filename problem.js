// "Problem-solving" AI opinion for one product.
//   GET /api/research/problem?name=product name  ->  { ok, score (0-10), reason, opinion: true }
//   Add &url=<YouTube link> and Gemini WATCHES the video first, then judges the product it sees  ->  also { watched: true, product }
// This is an AI OPINION from the product name only, not measured data. Gemini first, Groq as backup.
// Uses GEMINI_API_KEY and/or GROQ_API_KEY. Answers are kept in memory so the same product is not asked twice.
const cache = new Map();

function parse(text) {
  const i1 = text.indexOf('{'), i2 = text.lastIndexOf('}');
  if (i1 < 0 || i2 <= i1) return null;
  try { return JSON.parse(text.slice(i1, i2 + 1)); } catch (e) { return null; }
}

async function askGemini(key, prompt) {
  const names = [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-flash-lite-latest']
    .filter((v, i, a) => v && a.indexOf(v) === i);
  for (const m of names) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 500, responseMimeType: 'application/json' },
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const ps = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        const out = parse(ps.map((x) => x.text || '').join(''));
        if (out) return out;
      }
    } catch (e) { /* try the next model */ }
  }
  return null;
}

async function askGroq(key, prompt) {
  const model = process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b';
  try {
    const body = {
      model, temperature: 0, max_tokens: 800,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: 'You reply with JSON only.' }, { role: 'user', content: prompt }],
    };
    if (/gpt-oss/.test(model)) body.reasoning_effort = 'low';
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return parse((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '');
  } catch (e) { /* fall through */ }
  return null;
}


// Gemini can open a public YouTube link and watch/listen to the video itself.
function ytWatchUrl(u) {
  const m = String(u || '').match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? 'https://www.youtube.com/watch?v=' + m[1] : null;
}

async function askGeminiVideo(key, videoUrl, prompt) {
  const names = [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-flash-lite-latest']
    .filter((v, i, a) => v && a.indexOf(v) === i);
  for (const m of names) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(70000),
        body: JSON.stringify({
          contents: [{ parts: [{ fileData: { fileUri: videoUrl } }, { text: prompt }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 1200, responseMimeType: 'application/json' },
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const ps = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        const out = parse(ps.map((x) => x.text || '').join(''));
        if (out) return out;
      }
    } catch (e) { /* try the next model */ }
  }
  return null;
}

module.exports = function (app) {
  app.get('/api/research/problem', async (req, res) => {
    const name = String(req.query.name || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!name) return res.status(400).json({ error: 'No product name given.' });
    const gemKey = process.env.GEMINI_API_KEY, groqKey = process.env.GROQ_API_KEY;
    const vurl = ytWatchUrl(req.query.url);
    if (vurl && gemKey) {
      const vk = 'video:' + vurl;
      if (cache.has(vk)) return res.json(cache.get(vk));
      const vprompt = 'Watch this video. Find the ONE main product it shows or sells. If it shows several products, pick the one the video is mostly about. ' +
        'Then judge how well that product solves a real everyday customer problem (0 = no real problem solved, a pure novelty; 10 = clearly solves a common, real problem). ' +
        'Base it on what you actually see and hear. If the video shows no clear product, set \"sure\" to false and \"score\" to null. ' +
        'Reply with JSON only: {\"sure\": true or false, \"product\": \"short product name\", \"score\": integer 0-10 or null, \"reason\": \"one short sentence, under 25 words\"}.';
      const vout = await askGeminiVideo(gemKey, vurl, vprompt);
      if (vout) {
        let vs = vout.score == null ? null : Math.round(Number(vout.score));
        if (vs != null && !(vs >= 0 && vs <= 10)) vs = null;
        if (vout.sure !== true) vs = null;
        const vres = { ok: true, opinion: true, watched: true, product: String(vout.product || '').slice(0, 120), score: vs, reason: String(vout.reason || '').slice(0, 200) };
        cache.set(vk, vres);
        return res.json(vres);
      }
      // could not watch the video: fall back to judging from the name below
    }
    const k = name.toLowerCase();
    if (cache.has(k)) return res.json(cache.get(k));
    if (!gemKey && !groqKey) return res.status(503).json({ error: 'Neither GEMINI_API_KEY nor GROQ_API_KEY is set on the server.' });
    const prompt = 'Text: "' + name.replace(/"/g, "'") + '". It may be a product name or a video title. Judge ONLY from this text how well ONE single product solves a real everyday customer problem ' +
      '(0 = no real problem solved, a pure novelty; 10 = clearly solves a common, real problem). ' +
      'Be strict: if the text is vague, is about several products (a list, a haul, "products you need"), is not a product, or you are not clearly sure, set "sure" to false and "score" to null. ' +
      'Reply with JSON only: {"sure": true or false, "score": integer 0-10 or null, "reason": "one short sentence, under 20 words"}.';
    let out = null;
    if (gemKey) out = await askGemini(gemKey, prompt);
    if (!out && groqKey) out = await askGroq(groqKey, prompt);
    if (!out) return res.status(503).json({ error: 'The AI is busy right now. Try again in a minute.' });
    let score = out.score == null ? null : Math.round(Number(out.score));
    if (score != null && !(score >= 0 && score <= 10)) score = null;
    if (out.sure !== true) score = null; // only show a score when the AI says it is sure
    const reason = String(out.reason || '').slice(0, 160);
    const result = { ok: true, opinion: true, score, reason };
    cache.set(k, result);
    res.json(result);
  });
};
