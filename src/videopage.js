// Public page of a concert's videos: staypit.com/videos/<id>. Anyone with the
// link watches the members' ≤ 30 s videos, without an account; WhatsApp,
// Messenger… read its Open Graph tags for the preview. Videos are deleted one
// month after the concert, then the page says so.
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const frDate=d=>{const t=Date.parse(String(d||"").slice(0,10)+"T12:00:00Z");return Number.isFinite(t)?new Date(t).toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}):""};

export function videoPageHTML(meta={},items=[],{base="",path=""}={}){
  const band=meta.artist||"Concert",where=[meta.venue,meta.city].filter(Boolean).join(" · "),day=frDate(meta.date);
  const name=`🎥 ${band}${where?" — "+where:""}`;
  const n=items.length;
  const desc=n?`${n} vidéo${n>1?"s":""} du concert${day?" du "+day:""}, filmée${n>1?"s":""} par les membres de STAYPIT, le radar metal.`:"Vidéos de concert partagées sur STAYPIT, le radar metal.";
  const list=n?items.map(v=>`<figure><video src="${esc(v.url)}" controls playsinline preload="metadata"></video><figcaption>🎥 Filmé par <b>${esc(v.by)}</b></figcaption></figure>`).join("")
    :`<p class="empty">Ces vidéos ne sont plus disponibles : elles sont supprimées un mois après le concert.</p>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(name)} — STAYPIT</title><meta name="description" content="${esc(desc)}"><meta name="theme-color" content="#070809">
<meta property="og:type" content="website"><meta property="og:site_name" content="STAYPIT · Radar Metal"><meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(base)}/staypit-banner.jpg"><meta property="og:url" content="${esc(base+path)}">
<meta name="twitter:card" content="summary_large_image"><meta name="robots" content="noindex">
<link rel="icon" href="/favicon-32.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>
*{box-sizing:border-box}body{margin:0;background:#070809;color:#e8ebee;font:15px/1.45 Inter,Arial,Helvetica,sans-serif}
.top{display:block;background:#000}.top img{display:block;width:100%;max-width:1051px;margin:0 auto}
main{max-width:640px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:6px 0 2px}.meta{color:#9aa4ae;margin:0 0 16px}
figure{margin:0 0 16px;border:1px solid #232a31;border-radius:14px;overflow:hidden;background:#0d1116}
video{display:block;width:100%;max-height:70vh;background:#000}
figcaption{padding:9px 12px;color:#b8c0c8;font-size:13px}figcaption b{color:#fff}
.empty{padding:18px;border:1px dashed #2c343d;border-radius:14px;color:#9aa4ae;text-align:center}
.btn{display:inline-flex;align-items:center;gap:8px;padding:11px 16px;border-radius:12px;text-decoration:none;font-weight:700;background:#d4141e;color:#fff}
.pitch{margin-top:22px;padding:14px;border:1px solid #232a31;border-radius:14px;background:#0d1116;color:#b8c0c8}.pitch b{color:#fff}
</style></head><body>
<a class="top" href="/"><img src="/staypit-banner.jpg" alt="STAYPIT · Radar Metal"></a>
<main><h1>${esc(band)}</h1><p class="meta">${esc([where,day].filter(Boolean).join(" · "))}${n?` · ${n} vidéo${n>1?"s":""}`:""}</p>
${list}
<a class="btn" href="/">🤘 Découvrir STAYPIT</a>
<div class="pitch"><b>STAYPIT · Radar Metal</b> : les actus, les sorties d’albums, les concerts près de chez toi et les vidéos des concerts où tu es allé. Gratuit, sans pub.</div>
</main></body></html>`;
}
