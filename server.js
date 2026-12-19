// Winner Finder: a separate small website. Not connected to the Shopify app.
// Set these in Render (Environment): CJ_API_KEY and SITE_PASSWORD.
// One failing request must never take the whole site down.
process.on('unhandledRejection', (e) => console.error('Unhandled error:', e && e.stack ? e.stack : e));
process.on('uncaughtException', (e) => console.error('Uncaught error:', e && e.stack ? e.stack : e));

const express = require('express');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.disable('x-powered-by');

const password = process.env.SITE_PASSWORD;
if (!password) {
  console.warn('SITE_PASSWORD is not set. The site is OPEN to anyone who has the link.');
} else {
  // Simple password gate (browser pops up a login box). Username can be anything.
  app.use((req, res, next) => {
    const h = req.headers.authorization || '';
    const given = Buffer.from(h.startsWith('Basic ') ? h.slice(6) : '', 'base64').toString();
    const pass = given.includes(':') ? given.slice(given.indexOf(':') + 1) : '';
    const a = Buffer.from(pass), b = Buffer.from(password);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Winner Finder"');
    res.status(401).send('Password needed.');
  });
}

require('./googleauth')(app);
require('./squad')(app);
require('./research')(app);
require('./identify')(app);
require('./winning')(app);
require('./viral')(app);
require('./problem')(app);
require('./storebuilder')(app);
require('./aliinfo')(app);
// Find the website folder whatever its spelling on GitHub (public, Public or Pubic).
const fs = require('fs');
const dirs = ['public', 'Public', 'Pubic'].map((d) => path.join(__dirname, d));
const site = dirs.find((d) => fs.existsSync(path.join(d, 'landing.html'))) || dirs.find((d) => fs.existsSync(d)) || dirs[0];
console.log('Serving website files from ' + site);
// The first page people see is the landing page. The dashboard lives at /app.
const page = (f) => (req, res) =>
  res.sendFile(path.join(site, f), { headers: { 'Cache-Control': 'no-cache' } }, (e) => {
    if (e) { console.error('Could not send ' + f + ': ' + e.message); if (!res.headersSent) res.status(500).send('Page not found: ' + f); }
  });
// Like big shops do: the server already knows who is signed in, so it writes that into the page before sending it.
// The header then shows the right name (or the Open app button) from the very first paint, with no flash.
app.get('/', (req, res) => {
  fs.readFile(path.join(site, 'landing.html'), 'utf8', (e, html) => {
    if (e) { console.error('Could not send landing.html: ' + e.message); return res.status(500).send('Page not found: landing.html'); }
    const who = req.userEmail ? { name: req.userName || req.userEmail } : null;
    const tag = '<script>window.__wfWho=' + JSON.stringify(who).replace(/</g, '\\u003c') + ';</script>';
    res.set('Cache-Control', 'no-store');
    res.type('html').send(html.replace('</head>', tag + '</head>'));
  });
});
app.get('/app', page('index.html'));
// One-time cleanup. Works ONLY while RESET_KEY is set on Render: delete that setting afterwards.
app.get('/admin/wipe', async (req, res) => {
  const key = process.env.RESET_KEY || '';
  const given = String(req.query.key || '');
  const ok = key && given.length === key.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key)) && req.query.confirm === 'yes';
  if (!ok) return res.status(403).send('Not allowed.');
  try { res.send((await require('./db').wipeAll()) ? 'Done. All saved products and searches were erased.' : 'Database is not connected.'); }
  catch (e) { console.error('wipe failed:', e.message || e); res.status(500).send('Wipe failed: ' + (e.message || e)); }
});
// One-time cleanup of saved YouTube videos. Works ONLY while RESET_KEY is set on Render: delete that setting afterwards.
app.get('/admin/clear-videos', async (req, res) => {
  const key = process.env.RESET_KEY || '';
  const given = String(req.query.key || '');
  const ok = key && given.length === key.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key)) && req.query.confirm === 'yes';
  if (!ok) return res.status(403).send('Not allowed.');
  try { res.send((await require('./db').clearVideos()) ? 'Done. Saved YouTube videos were cleared from every account.' : 'Database is not connected.'); }
  catch (e) { console.error('clear videos failed:', e.message || e); res.status(500).send('Failed: ' + (e.message || e)); }
});
// Temporary check: shows which website files the server can see. Safe to delete later.
app.get('/debug', (req, res) => {
  try {
    const files = fs.readdirSync(site).map((f) => ({ name: f, bytes: fs.statSync(path.join(site, f)).size }));
    res.json({ site, files, foldersFound: dirs.filter((d) => fs.existsSync(d)) });
  } catch (e) { res.status(500).json({ error: e.message, site }); }
});
app.use(express.static(site, { index: false }));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('Winner Finder running on port ' + port));
