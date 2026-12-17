// AI Shopify Store Builder: writes store name, tagline, product titles and descriptions.
// It only writes words. Prices and profit come from your real saved data, never from the AI.
const express = require('express');

async function askGemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('no gemini key');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.9 } }),
    signal: AbortSignal.timeout(25000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('gemini ' + r.status);
  const t = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text;
  if (!t) throw new Error('gemini empty');
  return t;
}

async function askGroq(prompt, model) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('no groq key');
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model: model, temperature: 0.7, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(40000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('groq ' + model + ' ' + r.status);
  const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!t) throw new Error('groq empty');
  return t;
}

function parse(t) {
  const s = String(t).replace(/```json|```/g, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s);
}


function hex(v, d) { return /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : d; }
function lum(h) {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function readable(bg) { return lum(bg) > 0.45 ? '#111111' : '#f5f5f5'; }
function cleanDesign(d) {
  d = d || {};
  const background = hex(d.background, '#0F1115'), primary = hex(d.primary, '#0F6E56');
  return {
    background, primary,
    text: readable(background),
    primaryText: readable(primary),
    font: ['modern', 'classic', 'friendly'].indexOf(d.font) >= 0 ? d.font : 'modern',
    heroTitle: String(d.heroTitle || '').slice(0, 80),
    heroText: String(d.heroText || '').slice(0, 200),
    buttonText: String(d.buttonText || 'Buy now').slice(0, 24)
  };
}

function cleanPage(g) {
  g = g || {};
  const t = (v, n) => String(v || '').slice(0, n);
  const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  return {
    headline: t(g.headline, 90), subheadline: t(g.subheadline, 220),
    benefits: arr(g.benefits, 4).map((x) => ({ title: t(x && x.title, 50), text: t(x && x.text, 200) })),
    steps: arr(g.steps, 4).map((x) => ({ title: t(x && x.title, 50), text: t(x && x.text, 200) })),
    specs: arr(g.specs, 6).map((x) => ({ label: t(x && x.label, 40), value: t(x && x.value, 80) })),
    compare: arr(g.compare, 5).map((x) => ({ feature: t(x && x.feature, 60), others: !!(x && x.others === true) })),
    faq: arr(g.faq, 4).map((x) => ({ q: t(x && x.q, 120), a: t(x && x.a, 300) })),
    closingTitle: t(g.closingTitle, 80), closingText: t(g.closingText, 220)
  };
}

const revCache = new Map(); // itemId -> { t, data }  (saves your RapidAPI quota: 1 hour)

async function loadReviews(id) {
  const hit = revCache.get(id);
  if (hit && Date.now() - hit.t < 3600000) return hit.data;
  const key = process.env.RAPIDAPI_KEY;
  if (!key) return { error: 'no key' };
  const r = await fetch('https://aliexpress-datahub.p.rapidapi.com/item_review?itemId=' + id + '&page=1', {
    headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': 'aliexpress-datahub.p.rapidapi.com' },
    signal: AbortSignal.timeout(25000)
  });
  const j = await r.json().catch(() => null);
  const res = j && j.result;
  if (!res || !res.status || res.status.data !== 'success') return { error: 'unavailable' };
  const st = (res.base && res.base.reviewStats) || {};
  const list = Array.isArray(res.resultList) ? res.resultList : [];
  const data = {
    average: Number(st.evarageStar || st.averageStar || 0) || 0,
    total: Number(st.totalNum || 0) || 0,
    reviews: list.map((x) => ({
      stars: Number(x && x.review && x.review.reviewStarts) || 0,
      text: String((x && x.review && x.review.reviewContent) || '').slice(0, 400),
      date: String((x && x.review && x.review.reviewDate) || '').slice(0, 20),
      buyer: String((x && x.buyer && x.buyer.buyerTitle) || '').slice(0, 20),
      country: String((x && x.buyer && x.buyer.buyerCountry) || '').slice(0, 4)
    })).filter((x) => x.text).slice(0, 6)
  };
  revCache.set(id, { t: Date.now(), data });
  return data;
}

module.exports = function (app) {
  app.get('/api/store-reviews', async (req, res) => {
    try {
      if (!req.userEmail) return res.status(401).json({ error: 'Please sign in first.' });
      const id = String(req.query.itemId || '').replace(/\D/g, '');
      if (!id) return res.status(400).json({ error: 'No product id.' });
      res.json(await loadReviews(id));
    } catch (e) {
      console.error('store-reviews failed:', e && e.message ? e.message : e);
      res.json({ error: 'unavailable' });
    }
  });

  app.post('/api/store-builder', express.json({ limit: '100kb' }), async (req, res) => {
    try {
      if (!req.userEmail) return res.status(401).json({ error: 'Please sign in first.' });
      const items = Array.isArray(req.body && req.body.products) ? req.body.products.slice(0, 10) : [];
      const names = items.map((p) => String((p && p.name) || '').slice(0, 200)).filter(Boolean);
      if (!names.length) return res.status(400).json({ error: 'Pick at least one product.' });
      const niche = String((req.body && req.body.niche) || '').slice(0, 80);
      const seed = Math.max(0, Math.min(99, parseInt(req.body && req.body.seed, 10) || 0));
      const prompt =
        'You design the look of a small online store. Use ONLY the product names given. Do NOT invent specs, sizes, materials, battery life, ' +
        'certifications, reviews, discounts, free shipping or guarantees. Keep claims general and honest. Simple English.\n' +
        (niche ? 'Store niche: ' + niche + '\n' : '') +
        'Products (numbered from 0):\n' + names.map((n, i) => i + ': ' + n).join('\n') + '\n' +
        'Pick a colour palette that fits these products. Colours must be 6-digit hex like #0F6E56.\n' +
        'Return ONLY JSON in this shape: {"storeName":"short brandable name","tagline":"under 10 words",' +
        '"design":{"background":"#hex page background","primary":"#hex button and header colour","font":"modern or classic or friendly",' +
        '"heroTitle":"under 8 words","heroText":"one short honest sentence","buttonText":"2 words"},' +
        '"page":{"headline":"under 10 words, about product number 0","subheadline":"one honest sentence",' +
        '"benefits":[{"title":"2 to 4 words","text":"one short sentence"}],' +
        '"steps":[{"title":"2 to 4 words","text":"one short sentence"}],' +
        '"specs":[{"label":"short label","value":"short value"}],' +
        '"compare":[{"feature":"short feature","others":true}],' +
        '"faq":[{"q":"question","a":"1 to 2 sentence answer"}],' +
        '"closingTitle":"under 8 words","closingText":"one short sentence"},' +
        '"products":[{"i":0,"title":"clean product title under 70 characters","description":"2 to 3 short sentences"}]}. ' +
        'One entry per product, same numbers. For product 0 give 4 benefits, 4 steps (how to start using it, general and safe), 4 to 6 specs, 4 to 5 compare rows and 4 faq items. Every benefit, spec and answer must only follow from what the name of product 0 says. Never give numbers (hours, watts, days, sizes) or warranty, shipping or returns promises. Specs: use general labels like Type, Best for, Power source only if the name shows it. For compare, others is true if a basic cheap alternative usually also has that feature, false if it usually lacks it; name no brands. Design number ' + seed + ': make the colours and words clearly different from other designs.';
      let out = null, last = '';
      for (const fn of [askGemini, (q) => askGroq(q, 'openai/gpt-oss-120b'), (q) => askGroq(q, 'qwen/qwen3.6-27b')]) {
        try { out = parse(await fn(prompt)); if (out && Array.isArray(out.products)) break; out = null; }
        catch (e) { last = e.message || String(e); console.error('store-builder AI failed:', last); }
      }
      if (!out) return res.status(502).json({ error: 'The AI is busy right now. Please try again in a minute.' });
      const byI = {};
      out.products.forEach((p) => { if (p && Number.isInteger(Number(p.i))) byI[Number(p.i)] = p; });
      res.json({
        storeName: String(out.storeName || '').slice(0, 60),
        tagline: String(out.tagline || '').slice(0, 120),
        design: cleanDesign(out.design),
        page: cleanPage(out.page),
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
