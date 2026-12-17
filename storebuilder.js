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

// ===== Gemini writes a complete custom page design (HTML + CSS). Shown only inside a sandboxed frame with no scripts. =====
async function askGeminiText(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('no gemini key');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=' + encodeURIComponent(key), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 1, maxOutputTokens: 12000 } }),
    signal: AbortSignal.timeout(50000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('gemini ' + r.status);
  const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
  const t = parts && parts.map((x) => x.text || '').join('');
  if (!t) throw new Error('gemini empty');
  return t;
}
async function askGroqText(prompt, model) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('no groq key');
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model: model, temperature: 1, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(60000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('groq ' + model + ' ' + r.status);
  const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!t) throw new Error('groq empty');
  return t;
}

function cleanHtml(raw, allowed) {
  let h = String(raw || '').replace(/```html|```/gi, '').trim();
  const a = h.search(/<!doctype|<html/i);
  if (a > 0) h = h.slice(a);
  h = h.slice(0, 80000);
  h = h.replace(/<(script|iframe|object|embed|form|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
  h = h.replace(/<\/?(script|iframe|object|embed|form|link|base|meta|input|button\s+formaction)\b[^>]*>/gi, '');
  h = h.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  h = h.replace(/javascript:/gi, '').replace(/@import[^;]*;?/gi, '').replace(/expression\s*\(/gi, '(');
  h = h.replace(/\b(src|href|srcset|poster|action|xlink:href)\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, attr, q, v1, v2) => {
    const v = (v1 !== undefined ? v1 : v2) || '';
    return (v.charAt(0) === '#' || allowed.indexOf(v) >= 0) ? m : attr + '="#"';
  });
  h = h.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (m, q, v) => (allowed.indexOf(v) >= 0 ? m : 'none'));
  return h;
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

  app.post('/api/store-design-html', express.json({ limit: '200kb' }), async (req, res) => {
    try {
      if (!req.userEmail) return res.status(401).json({ error: 'Please sign in first.' });
      const b = req.body || {};
      const t = (v, n) => String(v == null ? '' : v).slice(0, n);
      const image = /^https:\/\/[^\s"'<>]+$/.test(String(b.image || '')) ? String(b.image).slice(0, 500) : '';
      const price = Number(b.price) > 0 ? '$' + Number(b.price).toFixed(2) : null;
      const pg = b.page || {};
      const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
      const rev = b.rev || {};
      const content = {
        storeName: t(b.store, 60), tagline: t(b.tagline, 120), productTitle: t(b.title, 140), price: price,
        mainImageUrl: image || null,
        headline: t(pg.headline, 90), subheadline: t(pg.subheadline, 220),
        benefits: arr(pg.benefits, 4).map((x) => ({ title: t(x && x.title, 50), text: t(x && x.text, 200) })),
        howToStart: arr(pg.steps, 4).map((x) => ({ title: t(x && x.title, 50), text: t(x && x.text, 200) })),
        specs: arr(pg.specs, 6).map((x) => ({ label: t(x && x.label, 40), value: t(x && x.value, 80) })),
        comparison: arr(pg.compare, 5).map((x) => ({ feature: t(x && x.feature, 60), basicOnesAlsoHaveIt: !!(x && x.others === true) })),
        faq: arr(pg.faq, 4).map((x) => ({ q: t(x && x.q, 120), a: t(x && x.a, 300) })),
        closingTitle: t(pg.closingTitle, 80), closingText: t(pg.closingText, 220),
        buttonText: t(b.buttonText, 24) || 'Buy now',
        realRating: Number(rev.average) > 0 && Number(rev.total) > 0 ? { average: Number(rev.average), ratings: Number(rev.total) } : null,
        realReviews: arr(rev.reviews, 6).map((x) => ({ stars: Number(x && x.stars) || 0, text: t(x && x.text, 400), buyer: t(x && x.buyer, 20), country: t(x && x.country, 4), date: t(x && x.date, 20) }))
      };
      const seed = Math.max(0, Math.min(999, parseInt(b.seed, 10) || 0));
      const prompt =
        'You are a senior web designer. Design ONE mobile-first product page as a single complete HTML document with ALL CSS inside one <style> tag.\n' +
        'You have full creative freedom. Choose any style, colours, layout, section order and mood you feel fits this product. Surprise me. This is design number ' + seed + ', so make it different from a usual template.\n' +
        'You may rewrite the headlines and text and add your own sections, in any tone you like, but never add new facts about the product.\n' +
        'Rules:\n' +
        '- No JavaScript. No external fonts, files, CDNs or links. System fonts only.\n' +
        '- The ONLY image you may use is exactly this URL: ' + (image || '(none, use CSS colour blocks instead)') + ' . You may repeat it (different sizes, object-fit crops). No other image and no url() except that URL. Use inline SVG or CSS shapes for icons.\n' +
        '- Take all product facts ONLY from the JSON below. Do NOT add reviews, ratings, discounts, strike-through prices, "free shipping", guarantees, stock counts, or any claim that is not in the JSON. Skip any section whose content is empty. If realReviews is empty, show a small honest note instead ("Not enough reviews yet").\n' +
        '- No health or medical claims: never say the product treats, heals, cures, prevents or relieves pain, tension or any condition, or improves blood flow, sleep, posture, weight, skin or any body function. Remove or reword any such claim found in the JSON.\n' +
        '- Mobile first, must look good from 360px wide. Do not use position:fixed. Buttons do not need to work.\n' +
        '- Keep the CSS short so the whole page gets finished. The page is NOT complete unless it has every part listed next. Do not leave any out, shorten lists or stop early (skip a part only if its content is empty). You may choose the order and look.\n' +
        '- Include (when content exists): header with store name, hero with product image and price, benefits, how to start, specs, comparison, real reviews, FAQ using <details>, closing call to action, footer with simple links (text only).\n' +
        'Return ONLY the HTML, starting with <!doctype html>. No explanation.\n\nCONTENT:\n' + JSON.stringify(content);
      let html = '', last = '';
      for (const fn of [askGeminiText, (q) => askGroqText(q, 'openai/gpt-oss-120b')]) {
        try { html = cleanHtml(await fn(prompt), image ? [image] : []); if (html.indexOf('<') >= 0 && /<body|<div|<main|<section/i.test(html)) break; html = ''; }
        catch (e) { last = e.message || String(e); console.error('store-design-html AI failed:', last); }
      }
      if (!html) return res.status(502).json({ error: 'The AI is busy right now. Please try again in a minute.' });
      res.json({ html });
    } catch (e) {
      console.error('store-design-html failed:', e && e.stack ? e.stack : e);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  });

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
        'certifications, reviews, discounts, free shipping or guarantees. Keep claims general and honest. No health or medical claims: never say the product treats, heals, cures, prevents or relieves pain, tension or any condition, or improves blood flow, sleep, posture, weight, skin or any body function. This applies to every field. Use simple English. You are free to choose any tone, style and wording you like for names, headlines and descriptions.\n' +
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
