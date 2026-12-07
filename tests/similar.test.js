import test from "node:test";
import assert from "node:assert/strict";
test("related artists: the band itself left out, default pictures dropped, at most 15",async()=>{
  const src=(await import("node:fs")).readFileSync(new URL("../src/server.js",import.meta.url),"utf8");
  const fn=src.match(/export function shapeRelated\(rows,exclude=""\)\{[^\n]*\}/)[0].replace("export ","");
  const normMusic=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const shapeRelated=new Function("normMusic",fn+";return shapeRelated")(normMusic);
  const r=shapeRelated([{name:"Malevolence"},{name:"Knocked Loose",nb_fan:"500000",picture_medium:"https://e-cdns-images.dzcdn.net/images/artist/abc/250x250.jpg"},{name:"Higher Power",picture_medium:"https://e-cdns-images.dzcdn.net/images/artist//250x250.jpg"}],"malevolence");
  assert.deepEqual(r.map(x=>x.name),["Knocked Loose","Higher Power"]);assert.equal(r[0].fans,500000);assert.ok(r[0].picture);assert.equal(r[1].picture,"");
  assert.equal(shapeRelated(Array.from({length:30},(_,i)=>({name:"B"+i}))).length,15)});
