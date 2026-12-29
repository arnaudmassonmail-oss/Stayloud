import test from "node:test";
import assert from "node:assert/strict";
test("videos can be posted from the concert day to 30 days after",async()=>{
  process.env.CLOUDFLARE_ACCOUNT_ID=process.env.CLOUDFLARE_ACCOUNT_ID||"";
  const src=(await import("node:fs")).readFileSync(new URL("../src/server.js",import.meta.url),"utf8");
  const fn=src.match(/export function videoWindow\(concertDay,today\)\{[^\n]*\}/)[0].replace("export ","");
  const videoWindow=new Function("VIDEO_DAYS",fn+";return videoWindow")(30);
  assert.deepEqual(videoWindow("2026-11-20","2026-11-20"),{open:true,started:true,daysLeft:30});
  assert.equal(videoWindow("2026-11-20","2026-12-20").open,true);assert.equal(videoWindow("2026-11-20","2026-12-21").open,false);
  assert.equal(videoWindow("2026-11-25","2026-11-20").started,false);assert.equal(videoWindow("","2026-11-20").open,false)});
test("public videos page: videos for anyone, escaped, and a clear message once deleted",async()=>{
  const {videoPageHTML}=await import("../src/videopage.js");
  const h=videoPageHTML({artist:"Gojira",venue:"Zénith",city:"Nantes",date:"2026-11-01"},[{url:"https://x.r2/v1.mp4?sig=1&a=2",by:"<arnaud>"}],{base:"https://staypit.com",path:"/videos/0123456789abcdef"});
  assert.match(h,/<video src="https:\/\/x\.r2\/v1\.mp4\?sig=1&amp;a=2"/);assert.match(h,/Filmé par <b>&lt;arnaud&gt;<\/b>/);
  assert.match(h,/og:url" content="https:\/\/staypit\.com\/videos\/0123456789abcdef"/);assert.match(h,/1 novembre 2026/);assert.match(h,/1 vidéo/);
  assert.match(videoPageHTML({},[]),/ne sont plus disponibles/)});
