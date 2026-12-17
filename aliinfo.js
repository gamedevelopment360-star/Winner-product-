// TEST ONLY (admin): shows the SHAPE of what AliExpress DataHub returns for one product.
// Open: /api/ali-shape?itemId=3256813118957584&kind=detail&v=2   (kind = detail or review)
function shape(v, path, out, depth) {
  if (out.length >= 160) return;
  if (v === null || v === undefined) { out.push(path + ': null'); return; }
  if (Array.isArray(v)) {
    out.push(path + ': [' + v.length + ' items]');
    if (v.length && depth < 6) shape(v[0], path + '[0]', out, depth + 1);
    return;
  }
  if (typeof v === 'object') {
    if (depth >= 6) { out.push(path + ': {…}'); return; }
    Object.keys(v).slice(0, 40).forEach((k) => shape(v[k], path ? path + '.' + k : k, out, depth + 1));
    return;
  }
  out.push(path + ': ' + String(v).replace(/\s+/g, ' ').slice(0, 50));
}

module.exports = function (app) {
  app.get('/api/ali-shape', async (req, res) => {
    try {
      const admins = String(process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
      if (!req.userEmail || admins.indexOf(String(req.userEmail).toLowerCase()) < 0) return res.status(403).type('text').send('Admin only.');
      const key = process.env.RAPIDAPI_KEY;
      if (!key) return res.status(500).type('text').send('No RAPIDAPI_KEY.');
      const id = String(req.query.itemId || '').replace(/\D/g, '');
      if (!id) return res.status(400).type('text').send('Add ?itemId=NUMBER');
      const kind = req.query.kind === 'review' ? 'review' : 'detail';
      const v = ['2', '3', '6'].indexOf(String(req.query.v)) >= 0 ? String(req.query.v) : '2';
      const path = kind === 'review' ? 'item_review' : 'item_detail_' + v;
      const url = 'https://aliexpress-datahub.p.rapidapi.com/' + path + '?itemId=' + id + (kind === 'review' ? '&page=1' : '');
      const r = await fetch(url, { headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': 'aliexpress-datahub.p.rapidapi.com' }, signal: AbortSignal.timeout(30000) });
      const text = await r.text();
      let j; try { j = JSON.parse(text); } catch (e) { return res.type('text').send('HTTP ' + r.status + ' (not JSON): ' + text.slice(0, 400)); }
      const out = ['HTTP ' + r.status + ' ' + path];
      shape(j, '', out, 0);
      res.type('text').send(out.join('\n'));
    } catch (e) {
      res.status(500).type('text').send('Error: ' + (e && e.message ? e.message : e));
    }
  });
};
