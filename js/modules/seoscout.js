/* SeoScout business module: local-first on-page SEO audit + BYOK AI suggestions.
   Flow: paste a URL (fetched in the browser when allowed) or paste page HTML -> on-page audit
   (title, description, headings, image alt text, structured data, page hints) -> save the audit
   -> optional AI improvement suggestions from the page you provided.
   Free: unlimited manual audits, up to ~20 AI suggestions per month (soft limit).
   Pro: unlimited AI suggestions + report export. SeoScout is an on-page audit tool; it does not
   connect to search engines, submit pages, or track rankings. v1 excludes whole-site crawling,
   search-engine submission, keyword rank tracking and backlink analysis. */

export const MODULE = {
  id: 'seoscout',
  title: 'Audit',
  order: 70,
  async init(ctx) {
    const api = makeSeoscout(ctx.config, ctx);
    ctx.seoscout = api;
    return api;
  },
  render(el) { el.__api.render(el); }
};

export function makeSeoscout(config, ctx) {
  const aiLimit = (ctx && ctx.limit) || null;
  const maxAI = (aiLimit && aiLimit.max) || 20;
  const isPro = () => Boolean(ctx && ctx.pro && ctx.pro.isPro && ctx.pro.isPro());
  const CAPTION = 'Suggestions are informational only. Results depend on many factors; SeoScout makes no ranking or traffic guarantees.';
  const SCOPE = 'SeoScout checks the pages you provide in your browser. It does not connect to search engines, submit pages, or track rankings. If a fetch is blocked by cross-origin rules, paste the page HTML instead.';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- on-page analysis (fully local, no key needed) ---------- */
  function analyse(url, html) {
    const src = String(html || '');
    const pick = (re) => { const m = src.match(re); return m ? m[1] : ''; };
    const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i).trim();
    const desc = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i).trim();
    const canonical = pick(/<link[^>]+rel=["']canonical["'][^>]+href=["']([\s\S]*?)["']/i).trim();
    const lang = pick(/<html[^>]+lang=["']([\s\S]*?)["']/i).trim();
    const hTags = (src.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi) || []).map((t) => {
      const inner = t.replace(/<[^>]+>/g, '');
      const level = Number(t.match(/^<h(\d)/i)[1]);
      return { level, text: inner.replace(/\s+/g, ' ').trim() };
    });
    const headings = hTags.filter((h) => h.text);
    const h1 = headings.filter((h) => h.level === 1);
    const imgs = (src.match(/<img\b[^>]*>/gi) || []);
    const imgsNoAlt = imgs.filter((t) => !/alt=["'][^"']+["']/i.test(t));
    const imgsEmptyAlt = imgs.filter((t) => /alt=["']\s*["']/i.test(t));
    const links = (src.match(/<a\b[^>]*href=/gi) || []).length;
    const internalOnly = (src.match(/<a\b[^>]*href=["']#?\/?/gi) || []).length;
    const hasJsonLd = /application\/ld\+json/i.test(src);
    const hasOg = /property=["']og:/i.test(src);
    const hasViewport = /name=["']viewport["']/i.test(src);
    const bytes = new Blob([src]).size;
    const checks = [];
    checks.push({ label: 'Page title', ok: title.length > 0, detail: title ? title : 'No <title> found.', hint: title.length < 25 ? 'Title is short; expand it to about 50-60 characters.' : title.length > 65 ? 'Title is long; trim it to about 50-60 characters.' : 'Title length looks fine.' });
    checks.push({ label: 'Meta description', ok: desc.length > 70, detail: desc ? desc : 'No meta description found.', hint: desc ? (desc.length > 170 ? 'Description is long; trim it to about 150-160 characters.' : 'Description looks usable.') : 'Add a meta description.' });
    checks.push({ label: 'Exactly one H1', ok: h1.length === 1, detail: h1.length + ' H1 found.', hint: h1.length === 0 ? 'Add one H1 that states the page topic.' : h1.length > 1 ? 'Keep one H1 and demote the others.' : 'H1 looks fine.' });
    checks.push({ label: 'Image alt text', ok: imgs.length === 0 || (imgsNoAlt.length === 0 && imgsEmptyAlt.length === 0), detail: imgs.length + ' images, ' + imgsNoAlt.length + ' missing alt, ' + imgsEmptyAlt.length + ' empty alt.', hint: imgsNoAlt.length || imgsEmptyAlt.length ? 'Add descriptive alt text to images without it.' : 'Image alt text looks fine.' });
    checks.push({ label: 'Structured data', ok: hasJsonLd, detail: hasJsonLd ? 'JSON-LD block present.' : 'No JSON-LD block found.', hint: hasJsonLd ? '' : 'Consider adding a JSON-LD block for this page type.' });
    checks.push({ label: 'Canonical link', ok: Boolean(canonical), detail: canonical ? canonical : 'No canonical link found.', hint: canonical ? '' : 'Add a canonical link if the page is duplicated.' });
    checks.push({ label: 'Open Graph tags', ok: hasOg, detail: hasOg ? 'og: tags present.' : 'No og: tags found.', hint: hasOg ? '' : 'Add og: tags for sharing.' });
    checks.push({ label: 'HTML lang attribute', ok: Boolean(lang), detail: lang ? 'lang="' + lang + '"' : 'No lang attribute on <html>.', hint: lang ? '' : 'Set lang on the <html> element.' });
    checks.push({ label: 'Viewport meta', ok: hasViewport, detail: hasViewport ? 'viewport meta present.' : 'No viewport meta found.', hint: hasViewport ? '' : 'Add a viewport meta for mobile.' });
    checks.push({ label: 'Page size', ok: bytes < 500000, detail: (bytes / 1024).toFixed(1) + ' KB of HTML, ' + links + ' links.', hint: bytes >= 500000 ? 'The HTML is large; consider trimming inline content.' : 'Page size looks reasonable.' });
    const passed = checks.filter((c) => c.ok).length;
    const score = Math.round((passed / checks.length) * 100);
    return {
      url: String(url || '').trim(), title, desc, canonical, lang, score, checks,
      h1Count: h1.length, headingCount: headings.length,
      imgCount: imgs.length, imgNoAlt: imgsNoAlt.length + imgsEmptyAlt.length,
      linkCount: links, internalOnlyCount: internalOnly,
      hasJsonLd, hasOg, hasViewport, bytes,
      createdAt: new Date().toISOString()
    };
  }

  async function fetchPage(url) {
    const u = String(url || '').trim();
    if (!u) return { ok: false, error: 'Enter a page URL or paste page HTML.' };
    try {
      const res = await fetch(u, { redirect: 'follow' });
      if (!res.ok) return { ok: false, error: 'Fetch failed (HTTP ' + res.status + '). If the site blocks cross-origin reads, paste the page HTML instead.' };
      const html = await res.text();
      return { ok: true, html };
    } catch (e) {
      return { ok: false, error: 'Fetch blocked (cross-origin). Paste the page HTML below to audit it.' };
    }
  }

  async function listAudits() {
    return (await ctx.db.getAll('audits')).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  async function saveAudit(a) {
    if (!a || !Array.isArray(a.checks)) return { ok: false, error: 'Nothing to save yet.' };
    const id = await ctx.db.add('audits', a);
    return { ok: true, id };
  }
  async function removeAudit(id) { await ctx.db.remove('audits', id); return { ok: true }; }

  /* ---------- AI suggestions (BYOK, no proxy) ---------- */
  function pageDataText(a) {
    const lines = (a.checks || []).map((c) => '- ' + c.label + ': ' + (c.ok ? 'ok' : 'needs work') + ' - ' + c.detail + (c.hint ? ' | hint: ' + c.hint : ''));
    return 'Page URL: ' + (a.url || 'unknown') + '\nTitle: ' + (a.title || '(none)') + '\nMeta description: ' + (a.desc || '(none)') +
      '\nHeadings: ' + a.headingCount + ' total, ' + a.h1Count + ' H1\nImages: ' + a.imgCount + ' total, ' + a.imgNoAlt + ' missing or empty alt text\nLinks: ' + a.linkCount +
      '\nStructured data: ' + (a.hasJsonLd ? 'present' : 'absent') + '\nCanonical: ' + (a.canonical || '(none)') +
      '\nChecklist:\n' + (lines.join('\n') || '(none)');
  }
  async function generateSuggestions(opts) {
    opts = opts || {};
    if (!isPro() && aiLimit && aiLimit.remaining() === 0) {
      return { ok: false, error: 'Free plan AI suggestions are used up this month (up to ~' + maxAI + '). Pro removes the limit.' };
    }
    const audits = await listAudits();
    const target = audits[0];
    if (!target) return { ok: false, error: 'Run an audit first, then ask for AI suggestions.' };
    const apiKey = (ctx.settings && ctx.settings.getKey()) || '';
    const r = await ctx.gemini.extract(pageDataText(target), { mock: !!opts.mock, apiKey, provider: 'gemini' });
    if (!r.ok) return { ok: false, error: r.error || 'AI request failed.' };
    if (!isPro() && aiLimit) aiLimit.recordUsage();
    return { ok: true, data: r.data };
  }

  /* ---------- export (Pro) ---------- */
  async function exportReport() {
    if (!isPro()) return { ok: false, error: 'Report export is a Pro feature. Upgrade to Pro to export your audit report.' };
    const audits = await listAudits();
    if (!audits.length) return { ok: false, error: 'Nothing to export yet.' };
    const lines = ['url,score,title,meta_description,h1_count,images,images_missing_alt,links,structured_data,saved_at'];
    for (const a of audits) {
      lines.push([a.url, a.score, a.title, a.desc, a.h1Count, a.imgCount, a.imgNoAlt, a.linkCount, a.hasJsonLd ? 'yes' : 'no', a.createdAt]
        .map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'seoscout-audit-report.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true, count: audits.length, file: 'seoscout-audit-report.csv' };
  }

  /* ---------- UI ---------- */
  async function render(el) {
    const api = el.__api;
    const audits = await listAudits();
    const aiLeft = aiLimit ? aiLimit.remaining() : maxAI;
    const rows = audits.slice(0, 8).map((a) =>
      '<div class="item"><b>' + esc(a.url || '(no url)') + '</b> <span class="muted small">score ' + a.score + '/100 - ' + esc(a.title || 'no title') + '</span>' +
      '<span class="grow"></span><button class="ghost" data-del="' + esc(a.id) + '">Delete</button></div>').join('');
    const current = audits[0];
    const checkHtml = current ? (current.checks || []).map((c) =>
      '<div class="item">' + (c.ok ? 'PASS' : 'FIX') + ' <b>' + esc(c.label) + '</b> <span class="muted small">' + esc(c.detail) + (c.hint ? ' - ' + esc(c.hint) : '') + '</span></div>').join('') : '';

    el.innerHTML =
      '<div class="panel"><h2>Audit a page</h2>' +
      '<p class="muted small">' + SCOPE + '</p>' +
      '<div class="row"><input data-x="url" placeholder="https://example.com/page" style="flex:1" /><button class="primary" data-x="fetch">Fetch page</button><button class="ghost" data-x="analyse">Analyse HTML</button></div>' +
      '<p class="muted small">Paste page HTML below when you cannot fetch the page:</p>' +
      '<textarea data-x="html" rows="6" placeholder="&lt;!DOCTYPE html&gt; ..."></textarea>' +
      '<div class="row"><button class="ghost" data-x="save">Save this audit</button><button class="ghost" data-x="exp">Export report (Pro)</button></div>' +
      '<p class="muted small" data-x="notice"></p>' +
      '</div>' +
      '<div class="panel"><h2>Last audit</h2><div class="list" data-x="checks">' + (checkHtml || '<p class="muted">No audit yet. Fetch a page or paste page HTML.</p>') + '</div></div>' +
      '<div class="panel"><h2>Your audits</h2><div class="list" data-x="audits">' + (rows || '<p class="muted">No saved audits yet.</p>') + '</div>' +
      '<p class="muted small">Free plan: unlimited manual audits plus up to ~' + maxAI + ' AI suggestions per month. Pro unlocks unlimited AI suggestions and report export.</p></div>' +
      '<div class="panel"><h2>AI improvement suggestions</h2>' +
      '<p class="muted small">Uses your own Gemini key, sent directly from your browser to the provider. We are not in the middle. ' + (isPro() ? 'Pro: unlimited suggestions.' : 'Free: up to ~' + maxAI + ' per month, ' + aiLeft + ' left.') + '</p>' +
      '<div class="row"><button class="ghost" data-x="ai">Generate suggestions</button><button class="ghost" data-x="aimock">Preview (offline demo)</button></div>' +
      '<div data-x="aiout" class="small"></div>' +
      '<p class="muted small">' + CAPTION + '</p></div>';

    const q = (x) => el.querySelector('[data-x="' + x + '"]');

    let last = null;
    async function renderChecks() {
      const list = await listAudits();
      const top = list[0];
      const box = q('[data-x="checks"]');
      if (!top) { box.innerHTML = '<p class="muted">No audit yet. Fetch a page or paste page HTML.</p>'; return; }
      box.innerHTML = (top.checks || []).map((c) =>
        '<div class="item">' + (c.ok ? 'PASS' : 'FIX') + ' <b>' + esc(c.label) + '</b> <span class="muted small">' + esc(c.detail) + (c.hint ? ' - ' + esc(c.hint) : '') + '</span></div>').join('');
    }
    async function renderAudits() {
      const list = await listAudits();
      const box = q('[data-x="audits"]');
      box.innerHTML = list.length ? list.slice(0, 8).map((a) =>
        '<div class="item"><b>' + esc(a.url || '(no url)') + '</b> <span class="muted small">score ' + a.score + '/100 - ' + esc(a.title || 'no title') + '</span>' +
        '<span class="grow"></span><button class="ghost" data-del="' + esc(a.id) + '">Delete</button></div>').join('') : '<p class="muted">No saved audits yet.</p>';
      box.querySelectorAll('[data-del]').forEach((b) => {
        b.addEventListener('click', async () => { await api.removeAudit(Number(b.dataset.del)); await render(el); });
      });
    }
    function renderAi(data) {
      const issues = (data.issues || []).map((i) => '<li><b>' + esc(i.title) + '</b>: ' + esc(i.detail) + '</li>').join('');
      const tips = (data.suggestions || []).map((s) => '<li>' + esc(s) + '</li>').join('');
      q('[data-x="aiout"]').innerHTML =
        '<p><b>' + esc(data.summary || '') + '</b></p>' +
        (issues ? '<p><b>Issues:</b></p><ul>' + issues + '</ul>' : '') +
        (tips ? '<p><b>Suggestions:</b></p><ul>' + tips + '</ul>' : '') +
        '<p class="muted small">' + CAPTION + '</p>';
    }

    q('[data-x="fetch"]').addEventListener('click', async () => {
      const url = q('[data-x="url"]').value;
      const r = await api.fetchPage(url);
      if (!r.ok) { q('[data-x="notice"]').textContent = r.error; return; }
      last = analyse(url, r.html);
      await renderChecks();
      q('[data-x="notice"]').textContent = 'Page fetched and analysed locally (' + last.checks.length + ' checks). Save it to keep it.';
    });
    q('[data-x="analyse"]').addEventListener('click', async () => {
      const html = q('[data-x="html"]').value;
      if (!html.trim()) { q('[data-x="notice"]').textContent = 'Paste page HTML first.'; return; }
      last = analyse(q('[data-x="url"]').value, html);
      await renderChecks();
      q('[data-x="notice"]').textContent = 'HTML analysed locally (' + last.checks.length + ' checks). Save it to keep it.';
    });
    q('[data-x="save"]').addEventListener('click', async () => {
      if (!last) { q('[data-x="notice"]').textContent = 'Run an audit first.'; return; }
      const r = await api.saveAudit(last);
      q('[data-x="notice"]').textContent = r.ok ? 'Audit saved locally.' : r.error;
      if (r.ok) await renderAudits();
    });
    q('[data-x="exp"]').addEventListener('click', async () => {
      const r = await api.exportReport();
      q('[data-x="notice"]').textContent = r.ok ? 'Exported ' + r.count + ' audits to ' + r.file + '.' : r.error;
    });
    q('[data-x="ai"]').addEventListener('click', async () => {
      const r = await api.generateSuggestions({});
      if (r.ok) renderAi(r.data);
      else q('[data-x="aiout"]').innerHTML = '<p class="muted small">' + esc(r.error || 'Suggestions failed.') + '</p>';
    });
    q('[data-x="aimock"]').addEventListener('click', async () => {
      const r = await api.generateSuggestions({ mock: true });
      if (r.ok) renderAi(r.data);
      else q('[data-x="aiout"]').innerHTML = '<p class="muted small">' + esc(r.error || 'Suggestions failed.') + '</p>';
    });
  }

  return { analyse, fetchPage, listAudits, saveAudit, removeAudit, generateSuggestions, exportReport, render };
}