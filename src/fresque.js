// FRESQUE : parties de dessin à plusieurs téléphones (application à part, /fresque/).
// Une photo est déchirée en N morceaux (la découpe se recalcule à partir d'une
// graine, voir public/fresque/tear.js) ; chacun dessine son morceau, puis on
// réunit le tout. Le serveur ne garde que la photo, les dessins rendus et
// l'état de la partie : dans R2 s'il est configuré (sous fresque/), sinon en
// mémoire (perdu au redémarrage).
import crypto from "node:crypto";
import express from "express";
import {r2Config,presign} from "./r2.js";
import {makeLimiter} from "./ratelimit.js";

export const FRESQUE_STYLES=["graphite","couleur","fusain","posca","feutre","aquarelle","pastel","stylo","gouache","bombe"];
const DAYS=30,ALPHA="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",CODE=/^[A-HJ-NP-Z2-9]{6}$/;
const MAX_PHOTO=4*1024*1024,MAX_PIECE=6*1024*1024;

export function memoryStore({maxBytes=200*1024*1024}={}){
  const m=new Map();let bytes=0;
  return {
    kind:"memory",
    async get(k){const v=m.get(k);return v?{body:v.body,type:v.type}:null},
    async put(k,body,type){const old=m.get(k);if(old){bytes-=old.body.length;m.delete(k)}m.set(k,{body,type});bytes+=body.length;
      while(bytes>maxBytes&&m.size>1){const [ok,ov]=m.entries().next().value;m.delete(ok);bytes-=ov.body.length}},
  };
}
export function r2Store(cfg=r2Config()){
  return {
    kind:"r2",
    async get(k){const r=await fetch(presign("GET",k,{cfg,expires:60}));if(r.status===404)return null;if(!r.ok)throw new Error(`R2 ${r.status}`);
      return {body:Buffer.from(await r.arrayBuffer()),type:r.headers.get("content-type")||"application/octet-stream"}},
    async put(k,body,type){const r=await fetch(presign("PUT",k,{cfg,expires:60,headers:{"Content-Type":type}}),{method:"PUT",headers:{"Content-Type":type},body});if(!r.ok)throw new Error(`R2 ${r.status}`)},
  };
}

export function newCode(rand=crypto.randomBytes){const b=rand(6);let s="";for(let i=0;i<6;i++)s+=ALPHA[b[i]%ALPHA.length];return s}
const token=()=>crypto.randomBytes(16).toString("hex");
const same=(a,b)=>{a=Buffer.from(String(a||""));b=Buffer.from(String(b||""));return a.length===b.length&&a.length>0&&crypto.timingSafeEqual(a,b)};
const cleanName=s=>String(s||"").replace(/[\u0000-\u001f<>]/g,"").trim().slice(0,30);
export function decodeImage(dataUrl,max){
  const m=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl||""));if(!m)return null;
  const body=Buffer.from(m[2],"base64");if(!body.length||body.length>max)return null;
  const jpeg=body[0]===0xff&&body[1]===0xd8,png=body[0]===0x89&&body[1]===0x50,webp=body.slice(8,12).toString()==="WEBP";
  return jpeg||png||webp?{body,type:jpeg?"image/jpeg":png?"image/png":"image/webp"}:null;
}
// Ce que tout le monde peut voir d'une partie (jamais les clés).
export function publicGame(g){return {code:g.code,title:g.title,n:g.n,seed:g.seed,w:g.w,h:g.h,allowTrace:g.allowTrace,styleMode:g.styleMode,created:g.created,revealed:!!g.revealed,
  pieces:g.pieces.map(p=>({style:p.style,name:p.name,state:p.done?"done":p.token?"taken":"free",updated:p.updated||0}))}}

export function fresqueRouter({store=r2Config()?r2Store():memoryStore(),now=()=>Date.now(),createLimit=makeLimiter({max:12,windowMs:3600e3})}={}){
  const r=express.Router(),cache=new Map(),locks=new Map();
  const key=(code,f)=>`fresque/${code}/${f}`;
  async function load(code){
    if(!CODE.test(code))return null;
    let g=cache.get(code);
    if(!g){const o=await store.get(key(code,"game.json"));if(!o)return null;g=JSON.parse(o.body.toString("utf8"));cache.set(code,g);if(cache.size>500)cache.delete(cache.keys().next().value)}
    return now()-g.created>DAYS*864e5?null:g;
  }
  const save=g=>{cache.set(g.code,g);return store.put(key(g.code,"game.json"),Buffer.from(JSON.stringify(g)),"application/json")};
  // Une seule modification à la fois par partie (deux joueurs qui rejoignent en même temps).
  const locked=(code,job)=>{const prev=locks.get(code)||Promise.resolve();const p=prev.then(job,job);locks.set(code,p.catch(()=>{}));return p};
  const fail=(res,status,error)=>res.status(status).json({error});
  const wrap=fn=>(req,res)=>fn(req,res).catch(e=>{console.error("Fresque:",e?.message||e);fail(res,502,"Le serveur n’a pas pu enregistrer, réessaie.")});

  r.post("/api/fresque",wrap(async(req,res)=>{
    const ip=req.ip||"?";if(!createLimit.allowed(ip))return fail(res,429,"Trop de fresques créées, réessaie dans un moment.");
    const b=req.body||{},n=Number(b.n),w=Number(b.w),h=Number(b.h),seed=Number(b.seed);
    if(!Number.isInteger(n)||n<2||n>12)return fail(res,400,"Entre 2 et 12 morceaux.");
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<200||h<200||w>3000||h>3000)return fail(res,400,"Taille de photo invalide.");
    if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)return fail(res,400,"Graine invalide.");
    const styleMode=["same","random","choice"].includes(b.styleMode)?b.styleMode:"choice";
    const styles=Array.isArray(b.styles)?b.styles:[];
    if(styleMode!=="choice"&&(styles.length!==n||!styles.every(s=>FRESQUE_STYLES.includes(s))))return fail(res,400,"Styles invalides.");
    const photo=decodeImage(b.photo,MAX_PHOTO);if(!photo)return fail(res,400,"Photo manquante ou trop lourde.");
    createLimit.add(ip);
    let code;for(let i=0;i<8;i++){code=newCode();if(!(await load(code)))break}
    const g={code,title:cleanName(b.title)||"Fresque",n,seed,w,h,allowTrace:b.allowTrace!==false,styleMode,created:now(),hostKey:token(),revealed:false,
      pieces:Array.from({length:n},(_,i)=>({style:styleMode==="choice"?"":styles[i],name:"",token:"",done:false,updated:0}))};
    await store.put(key(code,"photo"),photo.body,photo.type);await save(g);
    res.status(201).json({code,hostKey:g.hostKey,game:publicGame(g)})}));

  r.get("/api/fresque/:code",wrap(async(req,res)=>{const g=await load(req.params.code);if(!g)return fail(res,404,"Partie introuvable (ou trop ancienne).");res.set("Cache-Control","no-store");res.json(publicGame(g))}));

  const sendImage=f=>wrap(async(req,res)=>{const g=await load(req.params.code);if(!g)return fail(res,404,"Partie introuvable.");
    const i=f==="photo"?-1:Number(req.params.i);if(f!=="photo"&&!(Number.isInteger(i)&&i>=0&&i<g.n&&g.pieces[i].done))return fail(res,404,"Ce morceau n’est pas encore dessiné.");
    const o=await store.get(key(g.code,f==="photo"?"photo":`piece-${i}`));if(!o)return fail(res,404,"Image introuvable.");
    res.set("Cache-Control",f==="photo"?"public, max-age=86400":"no-cache");res.type(o.type).send(o.body)});
  r.get("/api/fresque/:code/photo",sendImage("photo"));
  r.get("/api/fresque/:code/piece/:i",sendImage("piece"));

  // Prendre un morceau : on garde le sien (même jeton), sinon un morceau libre au hasard.
  r.post("/api/fresque/:code/join",wrap((req,res)=>locked(req.params.code,async()=>{
    const g=await load(req.params.code);if(!g)return fail(res,404,"Partie introuvable.");
    const b=req.body||{},name=cleanName(b.name);if(!name)return fail(res,400,"Indique ton prénom.");
    const mine=g.pieces.findIndex(p=>same(p.token,b.token));
    if(mine>=0){g.pieces[mine].name=name;await save(g);return res.json({piece:mine,token:g.pieces[mine].token,game:publicGame(g)})}
    const want=Number(b.piece),free=g.pieces.map((p,i)=>p.token?-1:i).filter(i=>i>=0);
    if(!free.length)return fail(res,409,"Tous les morceaux sont déjà pris.");
    const i=free.includes(want)?want:free[crypto.randomInt(free.length)],t=token();
    Object.assign(g.pieces[i],{token:t,name,updated:now()});await save(g);
    res.json({piece:i,token:t,game:publicGame(g)})})));

  r.post("/api/fresque/:code/piece/:i",wrap((req,res)=>locked(req.params.code,async()=>{
    const g=await load(req.params.code);if(!g)return fail(res,404,"Partie introuvable.");
    const i=Number(req.params.i),b=req.body||{};if(!(Number.isInteger(i)&&i>=0&&i<g.n))return fail(res,400,"Morceau invalide.");
    const p=g.pieces[i];if(!same(p.token,b.token)&&!same(g.hostKey,b.hostKey))return fail(res,403,"Ce morceau est dessiné par quelqu’un d’autre.");
    if(g.styleMode==="choice"){if(!FRESQUE_STYLES.includes(b.style))return fail(res,400,"Style invalide.");p.style=b.style}
    const img=decodeImage(b.image,MAX_PIECE);if(!img)return fail(res,400,"Dessin manquant ou trop lourd.");
    await store.put(key(g.code,`piece-${i}`),img.body,img.type);
    Object.assign(p,{done:true,updated:now()});if(!p.token)p.token=token();if(b.name)p.name=cleanName(b.name)||p.name;await save(g);
    res.json({ok:true,game:publicGame(g)})})));

  // Réservé à l'organisateur : libérer un morceau abandonné, ou tout révéler.
  r.post("/api/fresque/:code/host",wrap((req,res)=>locked(req.params.code,async()=>{
    const g=await load(req.params.code);if(!g)return fail(res,404,"Partie introuvable.");
    const b=req.body||{};if(!same(g.hostKey,b.hostKey))return fail(res,403,"Réservé à l’organisateur.");
    if(b.action==="reveal")g.revealed=true;
    else if(b.action==="release"){const i=Number(b.piece);if(!(Number.isInteger(i)&&i>=0&&i<g.n))return fail(res,400,"Morceau invalide.");Object.assign(g.pieces[i],{token:"",name:"",done:false,updated:now(),style:g.styleMode==="choice"?"":g.pieces[i].style})}
    else return fail(res,400,"Action inconnue.");
    await save(g);res.json({ok:true,game:publicGame(g)})})));
  return r;
}
