// TCR Agenda — Cloudflare Pages Functions
// 1) Qualquer endereço (ex.: /radical) abre o site (index.html) com status 200
// 2) Prévia do link no WhatsApp/Google com nome, endereço e logo de cada agenda
// 3) App instalável: manifesto por agenda (/m/<link>.webmanifest) e do painel (/m/_painel.webmanifest)

const API = 'https://script.google.com/macros/s/AKfycbxa-KsAo-iUNXeQrvj3lLfmlh2q4Cgeis7yDb6fiHebs86RqW0fWOVRpRx1NNneiBm5Ng/exec';
const BASE = 'https://agenda.tcrcontrol.com.br';
const RESERVADAS = new Set(['painel', 'admin', 'c', 'm', 'icons', 'functions', 'privacidade', 'termos']);
const CACHE_SEG = 600; // dados da agenda guardados por 10 minutos

export async function onRequest(ctx) {
  const { request, env, next } = ctx;
  const url = new URL(request.url);
  const partes = url.pathname.split('/').filter(Boolean);

  if (partes[0] === 'm' && partes[1]) return manifesto(decodeURIComponent(partes[1]).replace(/\.webmanifest$/, ''), ctx);

  let res = await next();
  // rota do site (ex.: /radical, /c/abc123): entrega o index.html com status 200
  if (res.status === 404 && request.method === 'GET') {
    const idx = await env.ASSETS.fetch(new URL('/', url).toString()); // (o Pages redireciona /index.html para /)
    res = new Response(await idx.text(), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;

  const p0 = (partes[0] || '').toLowerCase();
  if (p0 === 'painel') return reescrever(res, { titulo: 'Painel • TCR Agenda', descricao: 'Painel do estabelecimento e do profissional.', manifesto: '/m/_painel.webmanifest', icone: '/icons/tcr-180.png', nomeApp: 'TCR Agenda', cor: '#0B0B0D' });
  if (!p0 || RESERVADAS.has(p0) || p0.includes('.')) return res;

  const d = await dadosAgenda(p0, ctx);
  if (!d) return res;
  const e = d.estabelecimento || {};
  const nome = d.titulo || e.nome || 'Agenda online';
  const unidade = (d.unidades || []).find(u => u.atual);
  return reescrever(res, {
    titulo: nome + ' • Agende seu horário online',
    descricao: [unidade && (d.unidades || []).length > 1 ? unidade.nome : '', e.endereco, e.descricao].filter(Boolean).join(' • ') || 'Agende seu horário online, 24h pelo celular.',
    imagem: d.logo ? imgTam(d.logo, 400) : (d.capa || ''),
    url: BASE + '/' + p0,
    manifesto: '/m/' + encodeURIComponent(p0) + '.webmanifest',
    icone: d.logo ? imgTam(d.logo, 180) : '/icons/tcr-180.png',
    nomeApp: e.nome || nome,
    cor: d.tema === 'barbearia' ? '#0D0D0F' : (e.cor || d.cor || '#C2185B')
  });
}

// imagens do Google Drive (lh3.googleusercontent.com/d/ID) aceitam "=sTAMANHO"
function imgTam(u, n) { return /lh3\.googleusercontent\.com/.test(u) ? u.replace(/=s\d+(-c)?$/, '') + '=s' + n + '-c' : u; }

async function dadosAgenda(slug, ctx) {
  const chave = new Request(BASE + '/__agenda/' + encodeURIComponent(slug));
  const cache = caches.default;
  const salvo = await cache.match(chave);
  if (salvo) { const j = await salvo.json(); return j.ok ? j.dados : null; }
  try {
    const r = await fetch(API + '?api=pagina&s=' + encodeURIComponent(slug), { redirect: 'follow', cf: { cacheTtl: 0 } });
    const j = await r.json();
    const guardar = new Response(JSON.stringify({ ok: !!j.ok, dados: j.ok ? j.dados : null }), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + (j.ok ? CACHE_SEG : 120) } });
    ctx.waitUntil(cache.put(chave, guardar));
    return j.ok ? j.dados : null;
  } catch (err) { return null; }
}

function reescrever(res, m) {
  const tags = [
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:locale', content: 'pt_BR' }],
    ['meta', { property: 'og:title', content: m.titulo }],
    ['meta', { property: 'og:description', content: m.descricao }],
    m.url ? ['meta', { property: 'og:url', content: m.url }] : null,
    m.imagem ? ['meta', { property: 'og:image', content: m.imagem }] : null,
    ['meta', { name: 'twitter:card', content: m.imagem ? 'summary' : 'summary' }],
    m.manifesto ? ['link', { rel: 'manifest', href: m.manifesto }] : null,
    m.icone ? ['link', { rel: 'apple-touch-icon', href: m.icone }] : null,
    ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
    ['meta', { name: 'mobile-web-app-capable', content: 'yes' }],
    ['meta', { name: 'apple-mobile-web-app-title', content: m.nomeApp || m.titulo }]
  ].filter(Boolean).map(([t, a]) => '<' + t + ' ' + Object.keys(a).map(k => k + '="' + esc(a[k]) + '"').join(' ') + '>').join('\n');
  return new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(m.titulo); } })
    .on('meta[name="description"]', { element(el) { el.setAttribute('content', m.descricao); } })
    .on('head', { element(el) { el.append(tags, { html: true }); } })
    .transform(new Response(res.body, { status: res.status, headers: semCacheHtml(res.headers) }));
}

function semCacheHtml(h) { const n = new Headers(h); n.delete('content-encoding'); n.delete('content-length'); n.delete('etag'); n.set('cache-control', 'public, max-age=60'); return n; }
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

async function manifesto(slug, ctx) {
  const icTcr = [{ src: '/icons/tcr-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/icons/tcr-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }];
  let m;
  if (slug === '_painel') {
    m = { id: '/painel', name: 'TCR Agenda – Painel', short_name: 'TCR Agenda', start_url: '/painel', scope: '/', display: 'standalone',
      background_color: '#0B0B0D', theme_color: '#0B0B0D', icons: icTcr };
  } else {
    const d = await dadosAgenda(slug.toLowerCase(), ctx);
    if (!d) return new Response('Agenda não encontrada', { status: 404 });
    const e = d.estabelecimento || {};
    const nome = e.nome || d.titulo || 'Agenda';
    const cor = d.tema === 'barbearia' ? '#0D0D0F' : (e.cor || d.cor || '#C2185B');
    m = { id: '/' + slug, name: nome, short_name: nome.length > 14 ? nome.split(' ')[0] : nome, description: 'Agende seu horário em ' + nome,
      start_url: '/' + slug, scope: '/', display: 'standalone', background_color: d.tema === 'barbearia' ? '#0D0D0F' : '#FBF8F6', theme_color: cor,
      icons: d.logo ? [{ src: imgTam(d.logo, 192), sizes: '192x192', purpose: 'any' }, { src: imgTam(d.logo, 512), sizes: '512x512', purpose: 'any' }] : icTcr };
  }
  return new Response(JSON.stringify(m), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=600' } });
}
