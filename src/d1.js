import crypto from "node:crypto";

function d1Config(){
  const accountId=String(process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const databaseId=String(process.env.CLOUDFLARE_D1_DATABASE_ID || "").trim();
  const apiToken=String(process.env.CLOUDFLARE_API_TOKEN || "").trim();
  return {accountId,databaseId,apiToken};
}

export function d1ConfigStatus(){
  const {accountId,databaseId,apiToken}=d1Config();
  return {
    configured:Boolean(accountId && databaseId && apiToken),
    accountId:accountId?"OK":"MISSING",
    databaseId:databaseId?"OK":"MISSING",
    apiToken:apiToken?"OK":"MISSING",
    accountIdLength:accountId.length,
    databaseIdLength:databaseId.length,
    apiTokenLength:apiToken.length
  };
}

export const d1Enabled = d1ConfigStatus().configured;

function d1Endpoint(){
  const {accountId,databaseId}=d1Config();
  return accountId && databaseId
    ? `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`
    : "";
}

let schemaPromise = null;

function hashToken(token){ return crypto.createHash("sha256").update(token).digest("hex"); }
function normalizeEmail(email){ return String(email || "").trim().toLowerCase(); }
function now(){ return new Date().toISOString(); }
function hashPassword(password,salt){ return crypto.scryptSync(String(password ?? ""),salt,64).toString("hex"); }
function publicUser(row){
  if(!row) return null;
  return {id:Number(row.id),username:row.username,email:row.email||null,created_at:row.created_at};
}
function checkPassword(row,password){
  if(!row)return false;
  const got=Buffer.from(hashPassword(String(password ?? ""),row.password_salt),"hex");
  const expected=Buffer.from(String(row.password_hash||""),"hex");
  return expected.length===got.length && crypto.timingSafeEqual(got,expected);
}

async function query(sql, params=[]){
  const {apiToken}=d1Config();
  if(!d1ConfigStatus().configured) throw new Error("D1 non configuré");
  const endpoint=d1Endpoint();
  const ac=new AbortController(), timer=setTimeout(()=>ac.abort(),15000);
  let r;
  try{
    r=await fetch(endpoint,{
      method:"POST",
      headers:{"Authorization":`Bearer ${apiToken}`,"Content-Type":"application/json"},
      body:JSON.stringify({sql,params}),signal:ac.signal
    });
  }finally{clearTimeout(timer)}
  const data=await r.json().catch(()=>({}));
  if(!r.ok || data?.success===false || data?.errors?.length){
    const msg=data?.errors?.map(x=>x.message).join("; ") || `Cloudflare D1 HTTP ${r.status}`;
    throw new Error(msg);
  }
  const result=Array.isArray(data?.result)?data.result[0]:null;
  if(result?.success===false) throw new Error(result?.error||"Erreur D1");
  return {rows:Array.isArray(result?.results)?result.results:[],meta:result?.meta||{}};
}

export async function ensureD1Schema(){
  if(!d1ConfigStatus().configured)return false;
  if(!schemaPromise){
    const statements=[
      `CREATE TABLE IF NOT EXISTS users(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sessions(
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_d1_sessions_user ON sessions(user_id)`,
      `CREATE TABLE IF NOT EXISTS password_resets(
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_d1_resets_user ON password_resets(user_id)`,
      `CREATE TABLE IF NOT EXISTS groups(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sync_key TEXT NOT NULL,
        name TEXT NOT NULL,
        normalized_name TEXT NOT NULL,
        mbid TEXT,
        style TEXT,
        disambiguation TEXT,
        country TEXT,
        photo_url TEXT,
        bandsintown_url TEXT,
        infoconcert_url TEXT,
        identity_source TEXT,
        identity_key TEXT,
        identity_locked INTEGER DEFAULT 0,
        description TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(user_id,sync_key)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_d1_groups_user ON groups(user_id)`,
      // Durable copy of each band's news (6 months) and upcoming concerts, so
      // a restarted server can show them instantly instead of re-collecting.
      `CREATE TABLE IF NOT EXISTS band_cache(
        band_key TEXT PRIMARY KEY,
        news_json TEXT,
        news_at TEXT,
        events_json TEXT,
        events_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS geo_cache(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)`,
      // Concerts a user marked "J'y vais" (going) or "Intéressé" (interested).
      `CREATE TABLE IF NOT EXISTS user_concerts(user_id INTEGER NOT NULL,ckey TEXT NOT NULL,status TEXT NOT NULL,data TEXT,updated_at TEXT,PRIMARY KEY(user_id,ckey))`,
      // Friends: one row per request (requester -> addressee); status
      // 'pending' until the addressee accepts, then 'accepted'.
      `CREATE TABLE IF NOT EXISTS friendships(requester_id INTEGER NOT NULL,addressee_id INTEGER NOT NULL,status TEXT NOT NULL,created_at TEXT,updated_at TEXT,PRIMARY KEY(requester_id,addressee_id))`,
      // When the user last closed the "Quoi de neuf chez tes amis" popup.
      `CREATE TABLE IF NOT EXISTS user_seen(user_id INTEGER PRIMARY KEY,friends_seen_at TEXT)`,
      // A band a user recommends to a friend ("Partager à un ami").
      `CREATE TABLE IF NOT EXISTS band_shares(id INTEGER PRIMARY KEY AUTOINCREMENT,from_id INTEGER NOT NULL,to_id INTEGER NOT NULL,artist_json TEXT NOT NULL,message TEXT,created_at TEXT)`,
      // Shares a recipient removed from his history (the share itself stays for the sender).
      `CREATE TABLE IF NOT EXISTS share_hidden(user_id INTEGER NOT NULL,share_id INTEGER NOT NULL,hidden_at TEXT,PRIMARY KEY(user_id,share_id))`,
      // Help › Contact: messages to the administrator, answered in the app.
      `CREATE TABLE IF NOT EXISTS support_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,subject TEXT,message TEXT NOT NULL,created_at TEXT,read_at TEXT,reply TEXT,replied_at TEXT,reply_seen_at TEXT)`,
      // Users someone blocked: no friend requests, shares or friend content between them.
      `CREATE TABLE IF NOT EXISTS user_blocks(user_id INTEGER NOT NULL,blocked_id INTEGER NOT NULL,created_at TEXT,PRIMARY KEY(user_id,blocked_id))`,
      // Alerts (new album / new concert) a user has already seen.
      `CREATE TABLE IF NOT EXISTS user_alert_seen(user_id INTEGER NOT NULL,akey TEXT NOT NULL,seen_at TEXT,PRIMARY KEY(user_id,akey))`,
      // Secret link of a user's agenda feed (calendar subscription).
      `CREATE TABLE IF NOT EXISTS calendar_tokens(user_id INTEGER PRIMARY KEY,token TEXT NOT NULL UNIQUE,created_at TEXT)`,
      // Shared answers of outside services (MusicBrainz, Deezer…), see apicache.js.
      `CREATE TABLE IF NOT EXISTS api_cache(key TEXT PRIMARY KEY,value TEXT NOT NULL,at INTEGER NOT NULL)`,
      // Private messages between friends.
      `CREATE TABLE IF NOT EXISTS direct_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,from_id INTEGER NOT NULL,to_id INTEGER NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,read_at TEXT,hidden_for TEXT DEFAULT '')`,
      `CREATE INDEX IF NOT EXISTS idx_dm_pair ON direct_messages(from_id,to_id,id)`,
      `CREATE INDEX IF NOT EXISTS idx_dm_to ON direct_messages(to_id,read_at)`,
      // Videos of a concert (≤ 30 s), stored in R2, deleted 1 month after the concert.
      `CREATE TABLE IF NOT EXISTS concert_videos(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,ckey TEXT NOT NULL,concert_date TEXT NOT NULL,title TEXT,r2_key TEXT NOT NULL,content_type TEXT,size INTEGER,duration REAL,status TEXT NOT NULL,reports INTEGER DEFAULT 0,created_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_concert_videos_ckey ON concert_videos(ckey)`,
      // "Signaler un concert": shows members add, visible once the admin approves.
      `CREATE TABLE IF NOT EXISTS community_concerts(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,title TEXT NOT NULL,bands TEXT,date TEXT NOT NULL,time TEXT,venue TEXT,city TEXT NOT NULL,lat REAL,lon REAL,url TEXT,note TEXT,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT,reviewed_at TEXT)`
    ];
    schemaPromise=(async()=>{
      for(const sql of statements) await query(sql);
      return true;
    })().catch(e=>{schemaPromise=null;throw e});
  }
  return schemaPromise;
}

export async function d1CreateUser(username,email,password){
  await ensureD1Schema();
  const u=String(username||"").trim(), e=normalizeEmail(email);
  if(!/^[A-Za-z0-9_.-]{3,32}$/.test(u)) throw new Error("Nom d'utilisateur invalide (3 à 32 caractères)");
  if(!/^\S+@\S+\.\S+$/.test(e)) throw new Error("Adresse e-mail invalide");
  if(String(password||"").length<6) throw new Error("Le mot de passe doit contenir au moins 6 caractères");
  const salt=crypto.randomBytes(16).toString("hex"), t=now();
  const q=await query(
    "INSERT INTO users(username,email,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,?,?,?)",
    [u,e,hashPassword(password,salt),salt,t,t]
  );
  return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE id=?",[q.meta.last_row_id])).rows[0]);
}

export async function d1AuthenticateUser(login,password){
  await ensureD1Schema();
  const l=String(login||"").trim();
  if(!l)return null;
  const rows=(await query(
    "SELECT * FROM users WHERE username=? COLLATE NOCASE OR email=? COLLATE NOCASE LIMIT 1",
    [l,normalizeEmail(l)]
  )).rows;
  const u=rows[0];
  if(!u || !checkPassword(u,password))return null;
  return publicUser(u);
}

export async function d1FindUserByEmail(email){
  await ensureD1Schema();
  return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE email=? COLLATE NOCASE",[normalizeEmail(email)])).rows[0]);
}

export async function d1UpdateUserEmail(userId,email){
  await ensureD1Schema();
  const e=normalizeEmail(email);
  if(!/^\S+@\S+\.\S+$/.test(e))throw new Error("Adresse e-mail invalide");
  await query("UPDATE users SET email=?,updated_at=? WHERE id=?",[e,now(),Number(userId)]);
  return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE id=?",[Number(userId)])).rows[0]);
}

// Login lasts 24 h, then name + password are asked again.
const SESSION_MS=1000*60*60*24;

export async function d1CreateSession(userId){
  await ensureD1Schema();
  const token=crypto.randomBytes(32).toString("base64url"),t=now(),expires=new Date(Date.now()+SESSION_MS).toISOString();
  await query("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)",[hashToken(token),Number(userId),t,expires]);
  return {token,expiresAt:expires};
}

export async function d1GetSession(token){
  if(!token)return null;
  await ensureD1Schema();
  const h=hashToken(token), rows=(await query(
    "SELECT u.id,u.username,u.email,u.created_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND s.created_at>?",
    [h,now(),new Date(Date.now()-SESSION_MS).toISOString()]
  )).rows;
  const u=rows[0];
  if(!u)return null;
  // Sessions are fixed 24 h from login (no rolling extension): the user
  // signs in again once a day.
  return publicUser(u);
}

export async function d1DeleteSession(token){
  if(!token)return;
  await ensureD1Schema();
  await query("DELETE FROM sessions WHERE token_hash=?",[hashToken(token)]);
}

export async function d1CreatePasswordReset(userId){
  await ensureD1Schema();
  const token=crypto.randomBytes(32).toString("base64url"),t=now(),expires=new Date(Date.now()+1000*60*30).toISOString();
  await query("DELETE FROM password_resets WHERE user_id=? OR expires_at<=?",[Number(userId),t]);
  await query("INSERT INTO password_resets(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)",[hashToken(token),Number(userId),t,expires]);
  return {token,expiresAt:expires};
}

export async function d1ConsumePasswordReset(token,newPassword){
  await ensureD1Schema();
  if(String(newPassword||"").length<6)throw new Error("Le mot de passe doit contenir au moins 6 caractères");
  const h=hashToken(token), row=(await query("SELECT * FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at>?",[h,now()])).rows[0];
  if(!row)throw new Error("Lien de réinitialisation invalide ou expiré");
  const salt=crypto.randomBytes(16).toString("hex"), t=now();
  await query("UPDATE users SET password_hash=?,password_salt=?,updated_at=? WHERE id=?",[hashPassword(newPassword,salt),salt,t,row.user_id]);
  await query("UPDATE password_resets SET used_at=? WHERE token_hash=?",[t,h]);
  await query("DELETE FROM sessions WHERE user_id=?",[row.user_id]);
  return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE id=?",[row.user_id])).rows[0]);
}

function syncKey(a){
  return String(a?.identity_key||"").trim()
    || (String(a?.mbid||"").trim()?`mbid:${String(a.mbid).trim()}`:"")
    || `name:${String(a?.normalized_name||a?.name||"").trim().toLowerCase()}`;
}

export async function d1UpsertGroup(userId,artist){
  await ensureD1Schema();
  const key=syncKey(artist),t=now(),uid=Number(userId);
  const identityKey=String(artist?.identity_key||"").trim();
  const mbid=String(artist?.mbid||"").trim();
  const normalizedName=String(artist?.normalized_name||artist?.name||"").trim().toLowerCase();
  let existing=(await query(`SELECT id,sync_key FROM groups WHERE user_id=? AND (sync_key=? OR (identity_key<>'' AND identity_key=?) OR (mbid<>'' AND mbid=?) OR (mbid='' AND identity_key='' AND normalized_name=?)) ORDER BY CASE WHEN sync_key=? THEN 0 ELSE 1 END,id LIMIT 1`,[uid,key,identityKey,mbid,normalizedName,key])).rows[0];
  // Legacy fallback: groups added from “À découvrir” in older builds could have
  // only the artist name in D1. If exactly one group has this normalized name,
  // reuse it so its identity can be upgraded without creating a duplicate.
  if(!existing && normalizedName){
    const sameName=(await query(`SELECT id,sync_key FROM groups WHERE user_id=? AND normalized_name=? ORDER BY id`,[uid,normalizedName])).rows;
    if(sameName.length===1) existing=sameName[0];
  }
  const values=[uid,key,String(artist.name||""),String(artist.normalized_name||""),artist.mbid||null,artist.style||null,artist.disambiguation||null,artist.country||null,artist.photo_url||null,artist.bandsintown_url||null,artist.infoconcert_url||null,artist.identity_source||null,artist.identity_key||null,artist.identity_locked?1:0,artist.description||null,artist.created_at||t,t];
  // UPDATE takes name…description + updated_at (never created_at): passing
  // created_at too made D1 reject the query ("Too many parameter values").
  const upd=[...values.slice(2,15),t];
  if(existing){
    if(existing.sync_key!==key){
      await query("DELETE FROM groups WHERE user_id=? AND sync_key=? AND id<>?",[uid,key,existing.id]);
      await query(`UPDATE groups SET sync_key=?,name=?,normalized_name=?,mbid=?,style=?,disambiguation=?,country=?,photo_url=?,bandsintown_url=?,infoconcert_url=?,identity_source=?,identity_key=?,identity_locked=?,description=?,updated_at=? WHERE id=?`,[key,...upd,existing.id]);
    }else{
      await query(`UPDATE groups SET name=?,normalized_name=?,mbid=?,style=?,disambiguation=?,country=?,photo_url=?,bandsintown_url=?,infoconcert_url=?,identity_source=?,identity_key=?,identity_locked=?,description=?,updated_at=? WHERE id=?`,[...upd,existing.id]);
    }
    return;
  }
  await query(`INSERT INTO groups(user_id,sync_key,name,normalized_name,mbid,style,disambiguation,country,photo_url,bandsintown_url,infoconcert_url,identity_source,identity_key,identity_locked,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,values);
}

export async function d1DeleteGroup(userId,artist){
  await ensureD1Schema();
  const uid=Number(userId),key=syncKey(artist),identityKey=String(artist?.identity_key||"").trim(),mbid=String(artist?.mbid||"").trim(),normalizedName=String(artist?.normalized_name||artist?.name||"").trim().toLowerCase();
  await query("DELETE FROM groups WHERE user_id=? AND (sync_key=? OR (identity_key<>'' AND identity_key=?) OR (mbid<>'' AND mbid=?) OR (mbid='' AND identity_key='' AND normalized_name=?))",[uid,key,identityKey,mbid,normalizedName]);
  // Legacy fallback for an older discovery entry whose identity key changed: if
  // there is exactly one remaining row with this normalized name, remove it too.
  if(normalizedName){
    const sameName=(await query(`SELECT id FROM groups WHERE user_id=? AND normalized_name=?`,[uid,normalizedName])).rows;
    if(sameName.length===1) await query(`DELETE FROM groups WHERE user_id=? AND id=?`,[uid,sameName[0].id]);
  }
}

export async function d1GetBandCache(keys){
  const list=[...new Set((keys||[]).filter(Boolean))];const out=new Map();
  if(!list.length||!d1ConfigStatus().configured)return out;
  await ensureD1Schema();
  for(let i=0;i<list.length;i+=80){
    const part=list.slice(i,i+80);
    const rows=(await query(`SELECT band_key,news_json,news_at,events_json,events_at FROM band_cache WHERE band_key IN (${part.map(()=>'?').join(',')})`,part)).rows;
    for(const r of rows)out.set(r.band_key,r);
  }
  return out;
}
export async function d1LoadGeoCache(){
  if(!d1ConfigStatus().configured)return [];
  await ensureD1Schema();
  return (await query("SELECT key,value FROM geo_cache")).rows;
}
export async function d1PutGeoBatch(entries){
  if(!entries?.length||!d1ConfigStatus().configured)return;
  await ensureD1Schema();const t=now();
  for(let i=0;i<entries.length;i+=30){
    const part=entries.slice(i,i+30);
    await query(`INSERT INTO geo_cache(key,value,updated_at) VALUES ${part.map(()=>'(?,?,?)').join(',')} ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,part.flatMap(([k,v])=>[k,JSON.stringify(v),t]));
  }
}
export async function d1PutBandNews(key,rows){
  if(!key||!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query(`INSERT INTO band_cache(band_key,news_json,news_at) VALUES(?,?,?) ON CONFLICT(band_key) DO UPDATE SET news_json=excluded.news_json,news_at=excluded.news_at`,[key,JSON.stringify(rows||[]),now()]);
}
export async function d1PutBandEvents(key,rows){
  if(!key||!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query(`INSERT INTO band_cache(band_key,events_json,events_at) VALUES(?,?,?) ON CONFLICT(band_key) DO UPDATE SET events_json=excluded.events_json,events_at=excluded.events_at`,[key,JSON.stringify(rows||[]),now()]);
}
export async function d1ListGroups(userId){
  await ensureD1Schema();
  return (await query("SELECT * FROM groups WHERE user_id=? ORDER BY name COLLATE NOCASE",[Number(userId)])).rows;
}

export async function d1MigrateLocalUser(user){
  await ensureD1Schema();
  const existing=(await query("SELECT id,username,email,password_hash,password_salt,created_at FROM users WHERE id=?",[Number(user.id)])).rows[0];
  if(existing)return publicUser(existing);
  const byEmail=(await query("SELECT id FROM users WHERE email=? COLLATE NOCASE",[normalizeEmail(user.email)])).rows[0];
  if(byEmail) return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE id=?",[byEmail.id])).rows[0]);
  const t=now();
  await query(
    "INSERT INTO users(id,username,email,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
    [Number(user.id),user.username,normalizeEmail(user.email),user.password_hash,user.password_salt,user.created_at||t,user.updated_at||t]
  );
  return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE id=?",[Number(user.id)])).rows[0]);
}

export async function d1ListUserConcerts(userId){
  if(!d1ConfigStatus().configured)return [];
  await ensureD1Schema();
  return (await query("SELECT ckey,status,data,updated_at FROM user_concerts WHERE user_id=?",[Number(userId)])).rows;
}
export async function d1SetUserConcert(userId,ckey,status,data){
  if(!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query("INSERT INTO user_concerts(user_id,ckey,status,data,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,ckey) DO UPDATE SET status=excluded.status,data=excluded.data,updated_at=excluded.updated_at",[Number(userId),String(ckey),String(status),JSON.stringify(data||{}),now()]);
}
export async function d1DeleteUserConcert(userId,ckey){
  if(!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query("DELETE FROM user_concerts WHERE user_id=? AND ckey=?",[Number(userId),String(ckey)]);
}

// ---- Friends ----
export async function d1FindUserByUsername(username){
  await ensureD1Schema();
  return publicUser((await query("SELECT id,username,email,created_at FROM users WHERE username=? COLLATE NOCASE LIMIT 1",[String(username||"").trim()])).rows[0]);
}
export async function d1ListFriendships(userId){
  await ensureD1Schema();
  const id=Number(userId);
  return (await query(
    "SELECT f.requester_id,f.addressee_id,f.status,f.created_at,u.id AS other_id,u.username AS other_name FROM friendships f JOIN users u ON u.id=(CASE WHEN f.requester_id=? THEN f.addressee_id ELSE f.requester_id END) WHERE f.requester_id=? OR f.addressee_id=?",
    [id,id,id]
  )).rows;
}
export async function d1RequestFriend(userId,otherId){
  await ensureD1Schema();
  const a=Number(userId),b=Number(otherId),t=now();
  const back=(await query("SELECT status FROM friendships WHERE requester_id=? AND addressee_id=?",[b,a])).rows[0];
  // The other person already asked: adding them back accepts the request.
  if(back){
    await query("UPDATE friendships SET status='accepted',updated_at=? WHERE requester_id=? AND addressee_id=?",[t,b,a]);
    return "accepted";
  }
  const mine=(await query("SELECT status FROM friendships WHERE requester_id=? AND addressee_id=?",[a,b])).rows[0];
  if(mine)return mine.status;
  await query("INSERT INTO friendships(requester_id,addressee_id,status,created_at,updated_at) VALUES(?,?,'pending',?,?)",[a,b,t,t]);
  return "pending";
}
export async function d1AcceptFriend(userId,otherId){
  await ensureD1Schema();
  const r=await query("UPDATE friendships SET status='accepted',updated_at=? WHERE requester_id=? AND addressee_id=? AND status='pending'",[now(),Number(otherId),Number(userId)]);
  return Number(r?.meta?.changes||0)>0;
}
export async function d1RemoveFriend(userId,otherId){
  await ensureD1Schema();
  const a=Number(userId),b=Number(otherId);
  await query("DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)",[a,b,b,a]);
}
// Concerts marked by the user's accepted friends.
export async function d1FriendsConcerts(userId){
  await ensureD1Schema();
  const id=Number(userId);
  return (await query(
    "SELECT c.user_id,u.username,c.ckey,c.status,c.data,c.updated_at FROM user_concerts c JOIN users u ON u.id=c.user_id WHERE c.user_id IN (SELECT addressee_id FROM friendships WHERE requester_id=? AND status='accepted' UNION SELECT requester_id FROM friendships WHERE addressee_id=? AND status='accepted')",
    [id,id]
  )).rows;
}
export async function d1GetFriendsSeen(userId){
  await ensureD1Schema();
  return (await query("SELECT friends_seen_at FROM user_seen WHERE user_id=?",[Number(userId)])).rows[0]?.friends_seen_at||null;
}
export async function d1SetFriendsSeen(userId,at){
  await ensureD1Schema();
  await query("INSERT INTO user_seen(user_id,friends_seen_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET friends_seen_at=excluded.friends_seen_at",[Number(userId),String(at||now())]);
}
export async function d1ShareBand(fromId,toIds,artist,message){
  await ensureD1Schema();
  const t=now(),json=JSON.stringify(artist||{}),msg=String(message||"").slice(0,280);
  for(const to of toIds)await query("INSERT INTO band_shares(from_id,to_id,artist_json,message,created_at) VALUES(?,?,?,?,?)",[Number(fromId),Number(to),json,msg,t]);
}
export async function d1SharesFor(userId,since){
  await ensureD1Schema();
  return (await query("SELECT s.id,s.from_id,u.username,s.artist_json,s.message,s.created_at FROM band_shares s JOIN users u ON u.id=s.from_id WHERE s.to_id=? AND s.created_at>? AND s.id NOT IN (SELECT share_id FROM share_hidden WHERE user_id=?) AND s.from_id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id=?) ORDER BY s.created_at DESC LIMIT 30",[Number(userId),String(since),Number(userId),Number(userId)])).rows;
}
// Small key/value cache (stored in geo_cache) for album streaming links.
export async function d1GetCacheValue(key){
  if(!d1ConfigStatus().configured)return null;
  await ensureD1Schema();
  const v=(await query("SELECT value FROM geo_cache WHERE key=?",[String(key)])).rows[0]?.value;
  try{return v?JSON.parse(v):null}catch{return null}
}
export async function d1SetCacheValue(key,value){
  if(!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query("INSERT INTO geo_cache(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",[String(key),JSON.stringify(value),now()]);
}

// ---- Help › Contact (support messages) ----
export async function d1FirstUserId(){
  await ensureD1Schema();
  return Number((await query("SELECT MIN(id) AS id FROM users")).rows[0]?.id||0);
}
export async function d1AddSupportMessage(userId,subject,message){
  await ensureD1Schema();
  await query("INSERT INTO support_messages(user_id,subject,message,created_at) VALUES(?,?,?,?)",[Number(userId),String(subject||"").slice(0,120),String(message).slice(0,3000),now()]);
}
export async function d1CountRecentSupport(userId,sinceIso){
  await ensureD1Schema();
  return Number((await query("SELECT COUNT(*) AS n FROM support_messages WHERE user_id=? AND created_at>?",[Number(userId),String(sinceIso)])).rows[0]?.n||0);
}
export async function d1MySupportMessages(userId){
  await ensureD1Schema();
  return (await query("SELECT id,subject,message,created_at,reply,replied_at,reply_seen_at FROM support_messages WHERE user_id=? ORDER BY id DESC LIMIT 50",[Number(userId)])).rows;
}
export async function d1MarkRepliesSeen(userId){
  await ensureD1Schema();
  await query("UPDATE support_messages SET reply_seen_at=? WHERE user_id=? AND reply IS NOT NULL AND reply_seen_at IS NULL",[now(),Number(userId)]);
}
export async function d1AllSupportMessages(){
  await ensureD1Schema();
  return (await query("SELECT m.id,m.user_id,u.username,u.email,m.subject,m.message,m.created_at,m.read_at,m.reply,m.replied_at FROM support_messages m LEFT JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 200")).rows;
}
export async function d1SupportCounts(userId,isAdmin){
  await ensureD1Schema();
  const mine=Number((await query("SELECT COUNT(*) AS n FROM support_messages WHERE user_id=? AND reply IS NOT NULL AND reply_seen_at IS NULL",[Number(userId)])).rows[0]?.n||0);
  const admin=isAdmin?Number((await query("SELECT COUNT(*) AS n FROM support_messages WHERE read_at IS NULL")).rows[0]?.n||0):0;
  return {myUnreadReplies:mine,adminUnread:admin};
}
export async function d1MarkSupportRead(id){
  await ensureD1Schema();
  await query("UPDATE support_messages SET read_at=COALESCE(read_at,?) WHERE id=?",[now(),Number(id)]);
}
export async function d1ReplySupport(id,reply){
  await ensureD1Schema();
  const t=now();
  await query("UPDATE support_messages SET reply=?,replied_at=?,reply_seen_at=NULL,read_at=COALESCE(read_at,?) WHERE id=?",[String(reply).slice(0,3000),t,t,Number(id)]);
}
export async function d1DeleteSupport(id){
  await ensureD1Schema();
  await query("DELETE FROM support_messages WHERE id=?",[Number(id)]);
}
// History of shares received ("Partages reçus"), newest first.
export async function d1SharesHistory(userId){
  await ensureD1Schema();
  return (await query("SELECT s.id,s.from_id,u.username,s.artist_json,s.message,s.created_at FROM band_shares s JOIN users u ON u.id=s.from_id WHERE s.to_id=? AND s.id NOT IN (SELECT share_id FROM share_hidden WHERE user_id=?) AND s.from_id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id=?) ORDER BY s.created_at DESC LIMIT 200",[Number(userId),Number(userId),Number(userId)])).rows;
}
export async function d1HideShare(userId,shareId){
  await ensureD1Schema();
  await query("INSERT OR IGNORE INTO share_hidden(user_id,share_id,hidden_at) VALUES(?,?,?)",[Number(userId),Number(shareId),now()]);
}
// ---- "Signaler un concert" (community concerts, approved by the admin) ----
const CC_COLS="c.id,c.user_id,u.username,c.title,c.bands,c.date,c.time,c.venue,c.city,c.lat,c.lon,c.url,c.note,c.status,c.created_at,c.reviewed_at";
export async function d1AddCommunityConcert(userId,c){
  await ensureD1Schema();
  await query("INSERT INTO community_concerts(user_id,title,bands,date,time,venue,city,lat,lon,url,note,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'pending',?)",[Number(userId),c.title,c.bands,c.date,c.time,c.venue,c.city,c.lat,c.lon,c.url,c.note,now()]);
}
export async function d1CountRecentCommunity(userId,sinceIso){
  await ensureD1Schema();
  return Number((await query("SELECT COUNT(*) AS n FROM community_concerts WHERE user_id=? AND created_at>?",[Number(userId),String(sinceIso)])).rows[0]?.n||0);
}
export async function d1MyCommunityConcerts(userId){
  await ensureD1Schema();
  return (await query(`SELECT ${CC_COLS} FROM community_concerts c LEFT JOIN users u ON u.id=c.user_id WHERE c.user_id=? ORDER BY c.id DESC LIMIT 50`,[Number(userId)])).rows;
}
export async function d1AllCommunityConcerts(){
  await ensureD1Schema();
  return (await query(`SELECT ${CC_COLS} FROM community_concerts c LEFT JOIN users u ON u.id=c.user_id ORDER BY (c.status='pending') DESC,c.id DESC LIMIT 200`)).rows;
}
export async function d1ApprovedCommunityConcerts(fromDay){
  await ensureD1Schema();
  return (await query(`SELECT ${CC_COLS} FROM community_concerts c LEFT JOIN users u ON u.id=c.user_id WHERE c.status='approved' AND c.date>=? ORDER BY c.date LIMIT 500`,[String(fromDay)])).rows;
}
export async function d1CountPendingCommunity(){
  await ensureD1Schema();
  return Number((await query("SELECT COUNT(*) AS n FROM community_concerts WHERE status='pending'")).rows[0]?.n||0);
}
export async function d1SetCommunityStatus(id,status){
  await ensureD1Schema();
  await query("UPDATE community_concerts SET status=?,reviewed_at=? WHERE id=?",[String(status),now(),Number(id)]);
}
export async function d1DeleteCommunityConcert(id){
  await ensureD1Schema();
  await query("DELETE FROM community_concerts WHERE id=?",[Number(id)]);
}
// ---- Shared cache of outside services' answers (apicache.js) ----
// Concert reminders: everyone who marked "J'y vais" for a concert on this day
// (YYYY-MM-DD), with their e-mail, and the friends of one member.
export async function d1GoingConcertsOn(day){
  if(!d1ConfigStatus().configured)return [];
  await ensureD1Schema();
  const rows=(await query("SELECT c.user_id,u.username,u.email,c.ckey,c.data FROM user_concerts c JOIN users u ON u.id=c.user_id WHERE c.status='going' AND c.data LIKE ?",['%'+String(day)+'%'])).rows;
  return rows.map(r=>{let d={};try{d=JSON.parse(r.data||"{}")}catch{}return {userId:Number(r.user_id),username:r.username,email:r.email||"",ckey:r.ckey,data:d}}).filter(r=>String(r.data?.date||"").slice(0,10)===String(day));
}
export async function d1FriendIds(userId){
  if(!d1ConfigStatus().configured)return [];
  await ensureD1Schema();
  const id=Number(userId);
  return (await query("SELECT CASE WHEN requester_id=? THEN addressee_id ELSE requester_id END AS id FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)",[id,id,id])).rows.map(r=>Number(r.id));
}
// ---- Concert videos ----
export async function d1UserConcertStatus(userId,ckey){
  await ensureD1Schema();
  const r=(await query("SELECT status,data FROM user_concerts WHERE user_id=? AND ckey=?",[Number(userId),String(ckey)])).rows[0];
  if(!r)return null;let data={};try{data=JSON.parse(r.data||"{}")}catch{}return {status:r.status,data};
}
export async function d1AddConcertVideo(v){
  await ensureD1Schema();
  const r=await query("INSERT INTO concert_videos(user_id,ckey,concert_date,title,r2_key,content_type,size,duration,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",[Number(v.userId),String(v.ckey),String(v.date),String(v.title||""),String(v.r2Key),String(v.contentType||""),Number(v.size)||0,Number(v.duration)||0,"pending",now()]);
  return Number(r.meta?.last_row_id||r.lastRowId||0)||Number((await query("SELECT MAX(id) AS id FROM concert_videos WHERE user_id=?",[Number(v.userId)])).rows[0]?.id||0);
}
export async function d1GetConcertVideo(id){await ensureD1Schema();return (await query("SELECT * FROM concert_videos WHERE id=?",[Number(id)])).rows[0]||null}
export async function d1SetConcertVideoStatus(id,status,size){await ensureD1Schema();await query("UPDATE concert_videos SET status=?,size=COALESCE(?,size) WHERE id=?",[String(status),size==null?null:Number(size),Number(id)])}
export async function d1ConcertVideos(ckey,viewerId){
  await ensureD1Schema();
  return (await query("SELECT v.id,v.user_id,u.username,v.r2_key,v.content_type,v.duration,v.created_at FROM concert_videos v JOIN users u ON u.id=v.user_id WHERE v.ckey=? AND v.status='ready' AND v.user_id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id=? UNION SELECT user_id FROM user_blocks WHERE blocked_id=?) ORDER BY v.created_at DESC LIMIT 60",[String(ckey),Number(viewerId),Number(viewerId)])).rows;
}
// Concerts with videos, most recent video first (Communauté › Vidéos de concerts).
export async function d1ConcertVideoGroups(limit=40){
  await ensureD1Schema();
  return (await query("SELECT ckey,MAX(concert_date) AS concert_date,MAX(title) AS title,COUNT(*) AS n,MAX(created_at) AS last FROM concert_videos WHERE status='ready' GROUP BY ckey ORDER BY last DESC LIMIT ?",[Number(limit)||40])).rows;
}
export async function d1CountConcertVideos(ckeys){
  await ensureD1Schema();if(!ckeys.length)return {};
  const rows=(await query(`SELECT ckey,COUNT(*) AS n FROM concert_videos WHERE status='ready' AND ckey IN (${ckeys.map(()=>"?").join(",")}) GROUP BY ckey`,ckeys.map(String))).rows;
  return Object.fromEntries(rows.map(r=>[r.ckey,Number(r.n)]));
}
export async function d1CountUserVideosSince(userId,sinceIso){await ensureD1Schema();return Number((await query("SELECT COUNT(*) AS n FROM concert_videos WHERE user_id=? AND created_at>?",[Number(userId),String(sinceIso)])).rows[0]?.n||0)}
export async function d1ReportConcertVideo(id){await ensureD1Schema();await query("UPDATE concert_videos SET reports=reports+1 WHERE id=?",[Number(id)])}
export async function d1DeleteConcertVideoRow(id){await ensureD1Schema();await query("DELETE FROM concert_videos WHERE id=?",[Number(id)])}
// Videos to remove: concert older than `beforeDay`, unfinished uploads older than a day.
export async function d1ExpiredConcertVideos(beforeDay,pendingBeforeIso){
  await ensureD1Schema();
  return (await query("SELECT id,r2_key FROM concert_videos WHERE concert_date<? OR (status='pending' AND created_at<?) LIMIT 500",[String(beforeDay),String(pendingBeforeIso)])).rows;
}
export async function d1UserVideoKeys(userId){await ensureD1Schema();return (await query("SELECT id,r2_key FROM concert_videos WHERE user_id=?",[Number(userId)])).rows}
// ---- Messages privés entre amis ----
export async function d1AreFriends(a,b){
  await ensureD1Schema();
  return Number((await query("SELECT COUNT(*) AS n FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))",[Number(a),Number(b),Number(b),Number(a)])).rows[0]?.n||0)>0;
}
export async function d1SendMessage(fromId,toId,body){
  await ensureD1Schema();
  const r=await query("INSERT INTO direct_messages(from_id,to_id,body,created_at) VALUES(?,?,?,?)",[Number(fromId),Number(toId),String(body),now()]);
  return Number(r.meta?.last_row_id||0);
}
// Messages of one conversation, oldest first; `before` pages backwards.
export async function d1ConversationMessages(me,other,{before=0,limit=50}={}){
  await ensureD1Schema();
  const a=Number(me),b=Number(other),tag=`,${a},`;
  const rows=(await query(`SELECT id,from_id,to_id,body,created_at,read_at FROM direct_messages WHERE ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?)) AND instr(','||COALESCE(hidden_for,'')||',',?)=0 ${before?"AND id<?":""} ORDER BY id DESC LIMIT ?`,[a,b,b,a,tag,...(before?[Number(before)]:[]),Math.min(100,Number(limit)||50)])).rows;
  return rows.reverse();
}
export async function d1MarkConversationRead(me,other){
  await ensureD1Schema();
  await query("UPDATE direct_messages SET read_at=? WHERE to_id=? AND from_id=? AND read_at IS NULL",[now(),Number(me),Number(other)]);
}
// One line per conversation: last message, unread count.
export async function d1Conversations(me){
  await ensureD1Schema();
  const a=Number(me),tag=`,${a},`;
  return (await query(`SELECT m.other_id,u.username,m.last_id,d.body,d.from_id,d.created_at,(SELECT COUNT(*) FROM direct_messages x WHERE x.to_id=? AND x.from_id=m.other_id AND x.read_at IS NULL AND instr(','||COALESCE(x.hidden_for,'')||',',?)=0) AS unread
    FROM (SELECT CASE WHEN from_id=? THEN to_id ELSE from_id END AS other_id,MAX(id) AS last_id FROM direct_messages WHERE (from_id=? OR to_id=?) AND instr(','||COALESCE(hidden_for,'')||',',?)=0 GROUP BY other_id) m
    JOIN direct_messages d ON d.id=m.last_id JOIN users u ON u.id=m.other_id ORDER BY m.last_id DESC LIMIT 100`,[a,tag,a,a,a,tag])).rows;
}
export async function d1UnreadMessages(me){
  await ensureD1Schema();
  const a=Number(me);return Number((await query("SELECT COUNT(*) AS n FROM direct_messages WHERE to_id=? AND read_at IS NULL AND instr(','||COALESCE(hidden_for,'')||',',?)=0",[a,`,${a},`])).rows[0]?.n||0);
}
export async function d1CountSentSince(me,sinceIso){await ensureD1Schema();return Number((await query("SELECT COUNT(*) AS n FROM direct_messages WHERE from_id=? AND created_at>?",[Number(me),String(sinceIso)])).rows[0]?.n||0)}
// "Supprimer la conversation": hidden for me only (the friend keeps it).
export async function d1HideConversation(me,other){
  await ensureD1Schema();const a=Number(me),b=Number(other);
  await query("UPDATE direct_messages SET hidden_for=COALESCE(hidden_for,'')||? WHERE ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?)) AND instr(','||COALESCE(hidden_for,'')||',',?)=0",[`,${a}`,a,b,b,a,`,${a},`]);
}
export async function d1GetMessage(id){await ensureD1Schema();return (await query("SELECT * FROM direct_messages WHERE id=?",[Number(id)])).rows[0]||null}
export async function d1ApiCacheGet(key){
  if(!d1ConfigStatus().configured)return null;
  await ensureD1Schema();
  const r=(await query("SELECT value,at FROM api_cache WHERE key=?",[String(key)])).rows[0];
  if(!r)return null;try{return {value:JSON.parse(r.value),at:Number(r.at)||0}}catch{return null}
}
export async function d1ApiCachePut(key,value,at){
  if(!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query("INSERT INTO api_cache(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at",[String(key),JSON.stringify(value),Number(at)]);
}
export async function d1ApiCachePrune(olderThan){
  if(!d1ConfigStatus().configured)return;
  await ensureD1Schema();
  await query("DELETE FROM api_cache WHERE at<?",[Number(olderThan)]);
}
// ---- Block a user (App Store / Play rules for user content) ----
export async function d1BlockUser(userId,otherId){
  await ensureD1Schema();
  const a=Number(userId),b=Number(otherId);
  await query("INSERT OR IGNORE INTO user_blocks(user_id,blocked_id,created_at) VALUES(?,?,?)",[a,b,now()]);
  await query("DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)",[a,b,b,a]);
}
export async function d1UnblockUser(userId,otherId){
  await ensureD1Schema();
  await query("DELETE FROM user_blocks WHERE user_id=? AND blocked_id=?",[Number(userId),Number(otherId)]);
}
export async function d1ListBlocks(userId){
  await ensureD1Schema();
  return (await query("SELECT b.blocked_id AS id,u.username,b.created_at FROM user_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.user_id=? ORDER BY u.username",[Number(userId)])).rows;
}
// True when either user blocked the other.
export async function d1BlockedBetween(a,b){
  await ensureD1Schema();
  return Number((await query("SELECT COUNT(*) AS n FROM user_blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)",[Number(a),Number(b),Number(b),Number(a)])).rows[0]?.n||0)>0;
}
// ---- "Supprimer mon compte": every row of the user, in every table ----
export async function d1DeleteAccount(userId){
  await ensureD1Schema();
  const id=Number(userId);
  const steps=[
    ["DELETE FROM share_hidden WHERE user_id=? OR share_id IN (SELECT id FROM band_shares WHERE from_id=? OR to_id=?)",[id,id,id]],
    ["DELETE FROM band_shares WHERE from_id=? OR to_id=?",[id,id]],
    ["DELETE FROM friendships WHERE requester_id=? OR addressee_id=?",[id,id]],
    ["DELETE FROM direct_messages WHERE from_id=? OR to_id=?",[id,id]],
    ["DELETE FROM user_blocks WHERE user_id=? OR blocked_id=?",[id,id]],
    ["DELETE FROM user_concerts WHERE user_id=?",[id]],
    ["DELETE FROM user_seen WHERE user_id=?",[id]],
    ["DELETE FROM user_alert_seen WHERE user_id=?",[id]],
    ["DELETE FROM calendar_tokens WHERE user_id=?",[id]],
    ["DELETE FROM support_messages WHERE user_id=?",[id]],
    // Approved concerts stay listed for everyone, without their author.
    ["UPDATE community_concerts SET user_id=0 WHERE user_id=? AND status='approved'",[id]],
    ["DELETE FROM community_concerts WHERE user_id=?",[id]],
    ["DELETE FROM groups WHERE user_id=?",[id]],
    ["DELETE FROM password_resets WHERE user_id=?",[id]],
    ["DELETE FROM sessions WHERE user_id=?",[id]],
    ["DELETE FROM api_cache WHERE key IN (?,?)",[`profile:${id}`,`pref:remind:${id}`]],
    ["DELETE FROM api_cache WHERE key LIKE ?",[`remind:sent:${id}:%`]],
    ["DELETE FROM concert_videos WHERE user_id=?",[id]],
    ["DELETE FROM users WHERE id=?",[id]]
  ];
  for(const [sql,params] of steps)await query(sql,params);
}
// ---- Alerts "nouvel album / nouveau concert" already seen ----
export async function d1AlertSeenKeys(userId){
  await ensureD1Schema();
  return new Set((await query("SELECT akey FROM user_alert_seen WHERE user_id=?",[Number(userId)])).rows.map(r=>r.akey));
}
export async function d1MarkAlertsSeen(userId,keys){
  await ensureD1Schema();const t=now(),list=[...new Set(keys)].filter(Boolean).map(k=>String(k).slice(0,200));
  for(let i=0;i<list.length;i+=30){const part=list.slice(i,i+30);
    await query(`INSERT OR IGNORE INTO user_alert_seen(user_id,akey,seen_at) VALUES ${part.map(()=>"(?,?,?)").join(",")}`,part.flatMap(k=>[Number(userId),k,t]));}
}
// ---- Agenda feed for phone calendars (secret link per user) ----
export async function d1CalendarToken(userId,renew=false){
  await ensureD1Schema();const id=Number(userId);
  if(!renew){const r=(await query("SELECT token FROM calendar_tokens WHERE user_id=?",[id])).rows[0];if(r?.token)return r.token}
  const token=crypto.randomBytes(24).toString("base64url");
  await query("INSERT INTO calendar_tokens(user_id,token,created_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token=excluded.token,created_at=excluded.created_at",[id,token,now()]);
  return token;
}
export async function d1UserByCalendarToken(token){
  await ensureD1Schema();
  return Number((await query("SELECT user_id FROM calendar_tokens WHERE token=?",[String(token)])).rows[0]?.user_id||0);
}
