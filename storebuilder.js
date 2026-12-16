// AI Shopify Store Builder: writes store name, tagline, product titles and descriptions.
// It only writes words. Prices and profit come from your real saved data, never from the AI.
const express = require('express');

async function askGemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('no gemini key');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } }),
    signal: AbortSignal.timeout(40000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('gemini ' + r.status);
  const t = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text;
  if (!t) throw new Error('gemini empty');
  return t;
}

async function askGroq(prompt) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('no groq key');
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model: 'llama-3.3-70b-versatile', temperature: 0.7, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(40000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('groq ' + r.status);
  const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!t) throw new Error('groq empty');
  return t;
}

function parse(t) {
  const s = String(t).replace(/```json|```/g, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s);
}

module.exports = function (app) {
  app.post('/api/store-builder', express.json({ limit: '100kb' }), async (req, res) => {
    try {
      if (!req.userEmail) return res.status(401).json({ error: 'Please sign in first.' });
      const items = Array.isArray(req.body && req.body.products) ? req.body.products.slice(0, 10) : [];
      const names = items.map((p) => String((p && p.name) || '').slice(0, 200)).filter(Boolean);
      if (!names.length) return res.status(400).json({ error: 'Pick at least one product.' });
      const niche = String((req.body && req.body.niche) || '').slice(0, 80);
      const prompt =
        'You write copy for a small online store. Use ONLY the product names given. Do NOT invent specs, sizes, materials, battery life, ' +
        'certifications, reviews, discounts or guarantees. Keep claims general and honest. Simple English.\n' +
        (niche ? 'Store niche: ' + niche + '\n' : '') +
        'Products (numbered from 0):\n' + names.map((n, i) => i + ': ' + n).join('\n') + '\n' +
        'Return ONLY JSON in this shape: {"storeName":"short brandable name","tagline":"under 10 words",' +
        '"products":[{"i":0,"title":"clean product title under 70 characters","description":"2 to 3 short sentences"}]}. ' +
        'One entry per product, same numbers.';
      let out = null, last = '';
      for (const fn of [askGemini, askGroq]) {
        try { out = parse(await fn(prompt)); if (out && Array.isArray(out.products)) break; out = null; }
        catch (e) { last = e.message || String(e); console.error('store-builder AI failed:', last); }
      }
      if (!out) return res.status(502).json({ error: 'The AI is busy right now. Please try again in a minute.' });
      const byI = {};
      out.products.forEach((p) => { if (p && Number.isInteger(Number(p.i))) byI[Number(p.i)] = p; });
      res.json({
        storeName: String(out.storeName || '').slice(0, 60),
        tagline: String(out.tagline || '').slice(0, 120),
        products: names.map((n, i) => ({
          i,
          title: String((byI[i] && byI[i].title) || n).slice(0, 120),
          description: String((byI[i] && byI[i].description) || '').slice(0, 800)
        }))
      });
    } catch (e) {
      console.error('store-builder failed:', e && e.stack ? e.stack : e);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  });
};
