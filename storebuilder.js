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
  // Shopify theme zip (no compression, built by hand so no extra package is needed)
  const THEME_FILES = {"config/settings_schema.json": "[\n  {\"name\":\"theme_info\",\"theme_name\":\"Winner Store\",\"theme_version\":\"1.0.0\",\"theme_author\":\"Winner Finder\",\"theme_documentation_url\":\"https://winner-product.onrender.com\",\"theme_support_url\":\"https://winner-product.onrender.com\"},\n  {\"name\":\"Colours\",\"settings\":[\n    {\"type\":\"color\",\"id\":\"accent\",\"label\":\"Accent colour\",\"default\":\"#d6006c\"},\n    {\"type\":\"color\",\"id\":\"bg\",\"label\":\"Page background\",\"default\":\"#ffffff\"},\n    {\"type\":\"color\",\"id\":\"text\",\"label\":\"Text colour\",\"default\":\"#111111\"}\n  ]}\n]\n", "config/settings_data.json": "{}\n", "sections/main-collection.liquid": "<div class=\"wrap\">\n  <h1>{{ collection.title }}</h1>\n  <div class=\"grid\">{% for product in collection.products %}{% render 'card', product: product %}{% endfor %}</div>\n</div>\n{% schema %}{\"name\":\"Collection\"}{% endschema %}\n", "sections/main-blog.liquid": "<div class=\"wrap\"><h1>{{ blog.title }}</h1>{% for article in blog.articles %}<p><a href=\"{{ article.url }}\"><b>{{ article.title }}</b></a><br>{{ article.excerpt_or_content | strip_html | truncate: 160 }}</p>{% endfor %}</div>\n{% schema %}{\"name\":\"Blog\"}{% endschema %}\n", "sections/hero.liquid": "<div class=\"hero\" {% if section.settings.image != blank %}style=\"background-image:linear-gradient(#0008,#0008),url({{ section.settings.image | image_url: width: 1600 }});color:#fff\"{% endif %}>\n  <h1>{{ section.settings.heading }}</h1>\n  <p>{{ section.settings.text }}</p>\n  {% if section.settings.button != blank %}<a class=\"btn\" href=\"{{ section.settings.link | default: routes.all_products_collection_url }}\">{{ section.settings.button }}</a>{% endif %}\n</div>\n{% schema %}\n{\"name\":\"Hero\",\"settings\":[\n {\"type\":\"text\",\"id\":\"heading\",\"label\":\"Heading\",\"default\":\"Welcome to our store\"},\n {\"type\":\"textarea\",\"id\":\"text\",\"label\":\"Text\",\"default\":\"Simple products, delivered to your door.\"},\n {\"type\":\"text\",\"id\":\"button\",\"label\":\"Button label\",\"default\":\"Shop now\"},\n {\"type\":\"url\",\"id\":\"link\",\"label\":\"Button link\"},\n {\"type\":\"image_picker\",\"id\":\"image\",\"label\":\"Background image\"}\n],\"presets\":[{\"name\":\"Hero\"}]}\n{% endschema %}\n", "sections/main-404.liquid": "<div class=\"wrap\" style=\"text-align:center;padding:60px 16px\"><h1>Page not found</h1><a class=\"btn\" href=\"{{ routes.root_url }}\">Back to the store</a></div>\n{% schema %}{\"name\":\"404\"}{% endschema %}\n", "sections/featured.liquid": "{%- assign col = section.settings.collection | default: collections.all -%}\n<div class=\"wrap\">\n  <h2>{{ section.settings.heading }}</h2>\n  <div class=\"grid\">{% for product in col.products limit: section.settings.count %}{% render 'card', product: product %}{% endfor %}</div>\n</div>\n{% schema %}\n{\"name\":\"Featured products\",\"settings\":[\n {\"type\":\"text\",\"id\":\"heading\",\"label\":\"Heading\",\"default\":\"Our products\"},\n {\"type\":\"collection\",\"id\":\"collection\",\"label\":\"Collection\"},\n {\"type\":\"range\",\"id\":\"count\",\"label\":\"How many\",\"min\":2,\"max\":12,\"step\":1,\"default\":8}\n],\"presets\":[{\"name\":\"Featured products\"}]}\n{% endschema %}\n", "sections/header.liquid": "<header class=\"site-head\">\n  <a class=\"logo\" href=\"{{ routes.root_url }}\">{{ shop.name }}</a>\n  <nav>\n    {% for link in linklists.main-menu.links %}<a href=\"{{ link.url }}\">{{ link.title }}</a>{% endfor %}\n    <a href=\"{{ routes.cart_url }}\">Cart ({{ cart.item_count }})</a>\n  </nav>\n</header>\n{% schema %}{\"name\":\"Header\"}{% endschema %}\n", "sections/main-search.liquid": "<div class=\"wrap\">\n  <h1>Search</h1>\n  <form action=\"{{ routes.search_url }}\" method=\"get\"><input type=\"search\" name=\"q\" value=\"{{ search.terms | escape }}\"><button class=\"btn\" type=\"submit\">Search</button></form>\n  {% if search.performed %}<div class=\"grid\">{% for item in search.results %}{% if item.object_type == 'product' %}{% render 'card', product: item %}{% else %}<a class=\"card\" href=\"{{ item.url }}\"><b>{{ item.title }}</b></a>{% endif %}{% endfor %}</div>{% endif %}\n</div>\n{% schema %}{\"name\":\"Search\"}{% endschema %}\n", "sections/footer.liquid": "<footer class=\"site-foot\">\n  {% for link in linklists.footer.links %}<a href=\"{{ link.url }}\">{{ link.title }}</a>{% endfor %}\n  <p>&copy; {{ 'now' | date: '%Y' }} {{ shop.name }}</p>\n</footer>\n{% schema %}{\"name\":\"Footer\"}{% endschema %}\n", "sections/main-page.liquid": "<div class=\"wrap\"><h1>{{ page.title }}</h1>{{ page.content }}</div>\n{% schema %}{\"name\":\"Page\"}{% endschema %}\n", "sections/main-article.liquid": "<div class=\"wrap\"><h1>{{ article.title }}</h1>{{ article.content }}</div>\n{% schema %}{\"name\":\"Article\"}{% endschema %}\n", "sections/product-page.liquid": "{%- assign acc = section.settings.accent | default: settings.accent -%}\n<div class=\"pw p-{{ section.settings.style }}\" style=\"--accent:{{ acc }}\">\n  <div class=\"pw-in\">\n    <div class=\"pw-media\">\n      {% if product.featured_media %}{{ product.featured_media | image_url: width: 1000 | image_tag: loading: 'eager', alt: product.title }}{% endif %}\n      <div class=\"thumbs\">{% for img in product.images offset: 1 limit: 4 %}{{ img | image_url: width: 300 | image_tag: loading: 'lazy', alt: product.title }}{% endfor %}</div>\n    </div>\n    <div class=\"pw-info\" id=\"buy\">\n      <h1>{{ product.title }}</h1>\n      <div class=\"price\">{{ product.selected_or_first_available_variant.price | money }}{% if product.compare_at_price > product.price %} <s>{{ product.compare_at_price | money }}</s>{% endif %}</div>\n      {% form 'product', product %}\n        {% unless product.has_only_default_variant %}\n          <select name=\"id\">{% for variant in product.variants %}<option value=\"{{ variant.id }}\" {% unless variant.available %}disabled{% endunless %}>{{ variant.title }} - {{ variant.price | money }}</option>{% endfor %}</select>\n        {% else %}\n          <input type=\"hidden\" name=\"id\" value=\"{{ product.selected_or_first_available_variant.id }}\">\n        {% endunless %}\n        <button class=\"btn\" type=\"submit\" {% unless product.selected_or_first_available_variant.available %}disabled{% endunless %}>{% if product.selected_or_first_available_variant.available %}{{ section.settings.button }}{% else %}Sold out{% endif %}</button>\n      {% endform %}\n      <div class=\"desc\">{{ product.description }}</div>\n    </div>\n  </div>\n  {% assign b = section.blocks | where: 'type', 'benefit' %}\n  {% if b.size > 0 %}<div class=\"sect\"><h2>{{ section.settings.benefits_title }}</h2><div class=\"tiles\">{% for x in b %}<div class=\"tile\" {{ x.shopify_attributes }}><b>{{ x.settings.title }}</b><div>{{ x.settings.text }}</div></div>{% endfor %}</div></div>{% endif %}\n  {% assign s = section.blocks | where: 'type', 'step' %}\n  {% if s.size > 0 %}<div class=\"sect\"><h2>{{ section.settings.steps_title }}</h2><div class=\"tiles steps\">{% for x in s %}<div class=\"tile\" {{ x.shopify_attributes }}><b>{{ forloop.index }}</b><b>{{ x.settings.title }}</b><div>{{ x.settings.text }}</div></div>{% endfor %}</div></div>{% endif %}\n  {% assign f = section.blocks | where: 'type', 'faq' %}\n  {% if f.size > 0 %}<div class=\"sect\"><h2>{{ section.settings.faq_title }}</h2>{% for x in f %}<details {{ x.shopify_attributes }}><summary>{{ x.settings.question }}</summary><div>{{ x.settings.answer }}</div></details>{% endfor %}</div>{% endif %}\n  {% if section.settings.closing_title != blank %}<div class=\"closing\"><h2>{{ section.settings.closing_title }}</h2><p>{{ section.settings.closing_text }}</p><a class=\"btn\" href=\"#buy\">{{ section.settings.button }}</a></div>{% endif %}\n</div>\n{% schema %}\n{\"name\":\"Product page\",\"settings\":[\n {\"type\":\"select\",\"id\":\"style\",\"label\":\"Page style\",\"default\":\"bold\",\"options\":[{\"value\":\"classic\",\"label\":\"Classic\"},{\"value\":\"bold\",\"label\":\"Bold\"},{\"value\":\"minimal\",\"label\":\"Minimal\"}]},\n {\"type\":\"color\",\"id\":\"accent\",\"label\":\"Accent colour (optional)\"},\n {\"type\":\"text\",\"id\":\"button\",\"label\":\"Button text\",\"default\":\"Add to cart\"},\n {\"type\":\"text\",\"id\":\"benefits_title\",\"label\":\"Benefits heading\",\"default\":\"Why you will like it\"},\n {\"type\":\"text\",\"id\":\"steps_title\",\"label\":\"Steps heading\",\"default\":\"How to start\"},\n {\"type\":\"text\",\"id\":\"faq_title\",\"label\":\"Questions heading\",\"default\":\"Questions\"},\n {\"type\":\"text\",\"id\":\"closing_title\",\"label\":\"Closing heading\"},\n {\"type\":\"textarea\",\"id\":\"closing_text\",\"label\":\"Closing text\"}\n],\n\"blocks\":[\n {\"type\":\"benefit\",\"name\":\"Benefit\",\"settings\":[{\"type\":\"text\",\"id\":\"title\",\"label\":\"Title\"},{\"type\":\"textarea\",\"id\":\"text\",\"label\":\"Text\"}]},\n {\"type\":\"step\",\"name\":\"Step\",\"settings\":[{\"type\":\"text\",\"id\":\"title\",\"label\":\"Title\"},{\"type\":\"textarea\",\"id\":\"text\",\"label\":\"Text\"}]},\n {\"type\":\"faq\",\"name\":\"Question\",\"settings\":[{\"type\":\"text\",\"id\":\"question\",\"label\":\"Question\"},{\"type\":\"textarea\",\"id\":\"answer\",\"label\":\"Answer\"}]}\n]}\n{% endschema %}\n", "sections/main-list.liquid": "<div class=\"wrap\">\n  <h1>Collections</h1>\n  <div class=\"grid\">{% for collection in collections %}<a class=\"card\" href=\"{{ collection.url }}\">{% if collection.image %}{{ collection.image | image_url: width: 500 | image_tag: loading: 'lazy' }}{% endif %}<b>{{ collection.title }}</b></a>{% endfor %}</div>\n</div>\n{% schema %}{\"name\":\"Collections list\"}{% endschema %}\n", "sections/main-cart.liquid": "<div class=\"wrap\">\n  <h1>Your cart</h1>\n  {% if cart.item_count == 0 %}\n    <p>Your cart is empty.</p><a class=\"btn\" href=\"{{ routes.all_products_collection_url }}\">Keep shopping</a>\n  {% else %}\n  <form action=\"{{ routes.cart_url }}\" method=\"post\">\n    <table class=\"cart\">\n    {% for item in cart.items %}\n      <tr>\n        <td>{% if item.image %}{{ item.image | image_url: width: 120 | image_tag: loading: 'lazy' }}{% endif %}</td>\n        <td><a href=\"{{ item.url }}\">{{ item.product.title }}</a><br>{% unless item.product.has_only_default_variant %}<small>{{ item.variant.title }}</small>{% endunless %}</td>\n        <td><input type=\"number\" min=\"0\" name=\"updates[]\" value=\"{{ item.quantity }}\"></td>\n        <td>{{ item.final_line_price | money }}</td>\n      </tr>\n    {% endfor %}\n    </table>\n    <p><b>Total: {{ cart.total_price | money }}</b></p>\n    <button class=\"btn\" type=\"submit\" name=\"update\">Update</button>\n    <button class=\"btn\" type=\"submit\" name=\"checkout\">Check out</button>\n  </form>\n  {% endif %}\n</div>\n{% schema %}{\"name\":\"Cart\"}{% endschema %}\n", "assets/theme.css": "*{box-sizing:border-box}\nbody{margin:0;background:var(--bg);color:var(--tx);font-family:system-ui,Arial,sans-serif;line-height:1.55}\nimg{max-width:100%;height:auto;display:block}\na{color:inherit}\n.wrap{max-width:1100px;margin:0 auto;padding:16px}\n.btn{display:inline-block;background:var(--accent);color:#fff;border:0;padding:13px 26px;font-size:16px;font-weight:700;border-radius:8px;text-decoration:none;cursor:pointer}\n.site-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid #8884}\n.site-head nav a{margin-right:14px;text-decoration:none}\n.logo{font-size:22px;font-weight:800;text-decoration:none}\n.site-foot{padding:28px 16px;border-top:1px solid #8884;text-align:center;font-size:13px}\n.site-foot a{margin:0 8px}\n.hero{padding:56px 16px;text-align:center;background-size:cover;background-position:center}\n.hero h1{font-size:34px;margin:0 0 10px}\n.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}\n@media(min-width:760px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}}\n.card{text-decoration:none;display:block}\n.card img{aspect-ratio:1;object-fit:cover;border-radius:10px}\n.card b{display:block;margin-top:6px}\ntable.cart{width:100%;border-collapse:collapse}\ntable.cart td{padding:10px 6px;border-bottom:1px solid #8884;vertical-align:middle}\ntable.cart input{width:60px;padding:6px}\n/* product page */\n.pw{padding:20px 0 40px;--pbg:#fff;--ptx:#111;--pff:system-ui,Arial,sans-serif;background:var(--pbg);color:var(--ptx);font-family:var(--pff)}\n.pw-in{max-width:1100px;margin:0 auto;padding:0 16px;display:grid;grid-template-columns:1fr;gap:20px}\n@media(min-width:760px){.pw-in{grid-template-columns:1fr 1fr;align-items:start}}\n.pw-media img{border-radius:var(--r,10px)}\n.pw .thumbs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}\n.pw h1{font-size:30px;line-height:1.15;margin:0 0 10px}\n.pw .price{font-size:28px;font-weight:800;margin-bottom:14px}\n.pw .price s{font-size:16px;opacity:.55;font-weight:400}\n.pw select{width:100%;padding:12px;margin-bottom:12px;font-size:16px}\n.pw .btn{width:100%;text-align:center;background:var(--accent)}\n.pw .sect{max-width:1100px;margin:0 auto;padding:26px 16px 0}\n.pw .sect h2{font-size:24px;margin:0 0 12px}\n.pw .tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}\n.pw .tile{padding:14px;border:1px solid #8886;border-radius:var(--r,10px)}\n.pw .steps .tile b:first-child{display:block;color:var(--accent);font-size:28px}\n.pw details{border-bottom:1px solid #8886;padding:10px 0}\n.pw summary{cursor:pointer;font-weight:700}\n.pw .closing{text-align:center;margin-top:30px;padding:30px 16px;background:var(--accent);color:#fff}\n.pw .closing .btn{background:#fff;color:var(--accent);width:auto}\n.p-classic{--pbg:#f6f0e4;--ptx:#2b2118;--pff:Georgia,\"Times New Roman\",serif;--r:0px}\n.p-classic .pw-media img,.p-classic .tile{border:1px solid #c9b99b;background:#fffaf0}\n.p-classic .btn{border:3px double #2b2118;background:transparent;color:#2b2118;letter-spacing:.12em;text-transform:uppercase;border-radius:0}\n.p-classic .sect h2{font-style:italic;text-align:center;border-bottom:1px solid #c9b99b;padding-bottom:8px}\n.p-bold{--pbg:#0b0b0b;--ptx:#fff;--pff:Impact,\"Arial Black\",system-ui,sans-serif;--r:0px}\n.p-bold h1,.p-bold .sect h2{text-transform:uppercase}\n.p-bold h1{font-size:40px}\n.p-bold .price{font-size:44px;font-weight:400}\n.p-bold .sect h2{border-left:8px solid var(--accent);padding-left:10px;font-size:30px;font-weight:400}\n.p-bold .tile{background:#1c1c1c;border:0}\n.p-bold .btn{border-radius:0;text-transform:uppercase;font-size:20px;padding:18px;font-weight:400}\n.p-minimal{--pbg:#fff;--ptx:#111;--r:2px}\n.p-minimal .pw-in,.p-minimal .sect{text-align:center}\n.p-minimal h1{font-weight:300;font-size:26px}\n.p-minimal .price{font-weight:400;font-size:18px}\n.p-minimal .sect{padding-top:44px}\n.p-minimal .sect h2{font-size:11px;letter-spacing:.25em;text-transform:uppercase;color:#888;font-weight:400}\n.p-minimal .tile{border:0;border-top:1px solid #e5e5e5;border-radius:0}\n.p-minimal .btn{border-radius:999px;background:#111}\n.p-minimal .tiles{grid-template-columns:1fr}\n", "locales/en.default.json": "{\"general\":{\"cart\":\"Cart\"}}\n", "templates/password.liquid": "<div class=\"wrap\" style=\"text-align:center;padding:60px 16px\">\n  <h1>{{ shop.name }}</h1>\n  <p>{{ shop.password_message }}</p>\n  {% form 'storefront_password' %}\n    {{ form.errors | default_errors }}\n    <input type=\"password\" name=\"password\" placeholder=\"Password\" required>\n    <button class=\"btn\" type=\"submit\">Enter</button>\n  {% endform %}\n</div>\n", "templates/article.json": "{\"sections\":{\"main\":{\"type\":\"main-article\"}},\"order\":[\"main\"]}\n", "templates/blog.json": "{\"sections\":{\"main\":{\"type\":\"main-blog\"}},\"order\":[\"main\"]}\n", "templates/404.json": "{\"sections\":{\"main\":{\"type\":\"main-404\"}},\"order\":[\"main\"]}\n", "templates/cart.json": "{\"sections\":{\"main\":{\"type\":\"main-cart\"}},\"order\":[\"main\"]}\n", "templates/list-collections.json": "{\"sections\":{\"main\":{\"type\":\"main-list\"}},\"order\":[\"main\"]}\n", "templates/product.json": "{\"sections\":{\"main\":{\"type\":\"product-page\",\"settings\":{\"style\":\"bold\"}}},\"order\":[\"main\"]}\n", "templates/index.json": "{\"sections\":{\"hero\":{\"type\":\"hero\",\"settings\":{\"heading\":\"Welcome to our store\",\"text\":\"Simple products, delivered to your door.\",\"button\":\"Shop now\"}},\"featured\":{\"type\":\"featured\",\"settings\":{\"heading\":\"Our products\",\"count\":8}}},\"order\":[\"hero\",\"featured\"]}\n", "templates/collection.json": "{\"sections\":{\"main\":{\"type\":\"main-collection\"}},\"order\":[\"main\"]}\n", "templates/search.json": "{\"sections\":{\"main\":{\"type\":\"main-search\"}},\"order\":[\"main\"]}\n", "templates/page.json": "{\"sections\":{\"main\":{\"type\":\"main-page\"}},\"order\":[\"main\"]}\n", "layout/password.liquid": "<!doctype html>\n<html lang=\"{{ request.locale.iso_code }}\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>{{ shop.name }}</title>\n{{ 'theme.css' | asset_url | stylesheet_tag }}\n<style>:root{--accent:{{ settings.accent }};--bg:{{ settings.bg }};--tx:{{ settings.text }}}</style>\n{{ content_for_header }}\n</head>\n<body>\n<main>{{ content_for_layout }}</main>\n</body>\n</html>\n", "layout/theme.liquid": "<!doctype html>\n<html lang=\"{{ request.locale.iso_code }}\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>{{ page_title }}{% unless page_title contains shop.name %} – {{ shop.name }}{% endunless %}</title>\n{% if page_description %}<meta name=\"description\" content=\"{{ page_description | escape }}\">{% endif %}\n{{ 'theme.css' | asset_url | stylesheet_tag }}\n<style>:root{--accent:{{ settings.accent }};--bg:{{ settings.bg }};--tx:{{ settings.text }}}</style>\n{{ content_for_header }}\n</head>\n<body>\n{% section 'header' %}\n<main>{{ content_for_layout }}</main>\n{% section 'footer' %}\n</body>\n</html>\n", "snippets/card.liquid": "<a class=\"card\" href=\"{{ product.url }}\">\n  {% if product.featured_media %}{{ product.featured_media | image_url: width: 500 | image_tag: loading: 'lazy', alt: product.title }}{% endif %}\n  <b>{{ product.title }}</b>\n  <span>{{ product.price | money }}</span>\n</a>\n"};
  function crc32(buf) {
    let c, crc = 0xFFFFFFFF;
    for (let n = 0; n < buf.length; n++) {
      c = (crc ^ buf[n]) & 0xFF;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
      crc = (crc >>> 8) ^ c;
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function makeZip(map) {
    const parts = [], central = [];
    let offset = 0;
    for (const name of Object.keys(map)) {
      const nameB = Buffer.from(name, 'utf8'), data = Buffer.from(map[name], 'utf8'), crc = crc32(data);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14);
      lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameB.length, 26); lh.writeUInt16LE(0, 28);
      parts.push(lh, nameB, data);
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
      ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16);
      ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameB.length, 28);
      ch.writeUInt32LE(offset, 42);
      central.push(ch, nameB);
      offset += 30 + nameB.length + data.length;
    }
    const cd = Buffer.concat(central), end = Buffer.alloc(22), count = Object.keys(map).length;
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat(parts.concat([cd, end]));
  }
  app.get('/api/shopify-theme.zip', (req, res) => {
    try {
      res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="winner-store-theme.zip"' });
      res.send(makeZip(THEME_FILES));
    } catch (e) { res.status(500).send('Could not make the theme file'); }
  });


  // Other apps may call the design route with the secret key in the x-design-key header
  function hasDesignKey(req) {
    const k = process.env.DESIGN_API_KEY || '';
    const got = String((req.headers && req.headers['x-design-key']) || '');
    if (k.length < 20 || got.length !== k.length) return false;
    try { return require('crypto').timingSafeEqual(Buffer.from(got), Buffer.from(k)); } catch (e) { return false; }
  }

  app.post('/api/store-design-html', express.json({ limit: '200kb' }), async (req, res) => {
    try {
      if (!req.userEmail && !hasDesignKey(req)) return res.status(401).json({ error: 'Please sign in first.' });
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
