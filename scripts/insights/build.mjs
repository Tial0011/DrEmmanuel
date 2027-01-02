import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const schemaVersion=1;
const required=new Set(['id','category','title','date','excerpt','body','links']);
const permitted=new Set([...required,'deadline','deadlineLabel','image','series']);
const categories=new Set(['thought','health','opportunity']);
const imagePattern=/^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:jpg|jpeg|png|webp|avif)$/i;
const bannedHost=/(^|\.)(?:chatgpt\.com|chat\.openai\.com|oaiusercontent\.com|oaistatic\.com|localhost|local|internal|library\.openai\.com)$/i;
const defaultFeed=path.resolve(here,'../../update/insights/posts.json');
const defaultMarks=process.env.DASHBOARD_MARKS||path.resolve(here,'../../update/insights/dashboard.json');
const defaultOutput=path.resolve(here,'../../insights');
const failure=(where,reason)=>{throw new Error(where+': '+reason)};
const ensure=(cond,where,reason)=>{if(!cond)failure(where,reason)};
const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const rank={thought:0,health:1,opportunity:2};
const order=(a,b)=>b.date.localeCompare(a.date)||rank[a.category]-rank[b.category]||a.id.localeCompare(b.id);

function text(value,max,where,{allowEmpty=false}={}){
 ensure(typeof value==='string'&&(allowEmpty||value.trim().length)&&value.length<=max,where,'expected a plain text string of acceptable length');
 ensure(!/[<>]/.test(value),where,'HTML and raw markup are not accepted');
 ensure(!/[\u0000-\u0008\u000B-\u001F\u007F]/u.test(value),where,'control characters are not accepted');
 ensure(!/(?:https?:\/\/|\bwww\.)/i.test(value),where,'put links in the source-links field');
 ensure(!/(?:\b(?:system|assistant|developer|user)\s*:\s|system prompt|private (?:chat|conversation)|do not publish|\bworking draft\b|\bfor internal use only\b)/i.test(value),where,'looks like raw chat, an editorial draft, or an internal instruction');
 ensure(!/(?:[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|(?:\+\d[\d\s-]{8,}\d)|\b(?:sk-[a-z0-9_-]{16,}|gh[pousr]_[a-z0-9]{16,}|AKIA[A-Z0-9]{16})\b|\b(?:MRN|chart number|hospital number|access token|API key|password)\s*[:=#]\s*\S)/i.test(value.replace(/RecruitmentPPost@un\.org/gi,'[official UNECA mailbox]')),where,'looks like personal contact, patient-identifying, or credential data');
 return value.trim();
}
function isoDay(value,where){
 ensure(typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value),where,'expected YYYY-MM-DD');
 const d=new Date(value+'T00:00:00Z');
 ensure(!Number.isNaN(+d)&&d.toISOString().slice(0,10)===value,where,'invalid calendar date');
 return value;
}
function verifyLink(link,where){
 ensure(isObj(link)&&Object.keys(link).length===2&&'label'in link&&'href'in link,where,'expected label and href only');
 const label=text(link.label,150,where+'.label');
 let u;
 try{u=new URL(link.href)}catch{failure(where+'.href','invalid URL')}
 ensure(typeof link.href==='string'&&link.href.length<=1800&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port,where+'.href','public HTTPS without credentials only');
 ensure(!bannedHost.test(u.hostname)&&u.hostname.includes('.')&&!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(u.hostname),where+'.href','private workspace/chat or non-public host is not accepted');
 ensure(![...u.searchParams.keys()].some(k=>/(?:token|secret|password|sig(?:nature)?|x-amz|x-goog|key|expires|auth)/i.test(k)),where+'.href','signed or credential-bearing URLs are not accepted');
 return {label,href:u.href};
}
function verifyPost(source,index){
 const where='post '+(index+1);
 ensure(isObj(source),where,'each row must be an object');
 for(const key of Object.keys(source))ensure(permitted.has(key),where,'unexpected field; provide only the editorial schema');
 for(const key of required)ensure(key in source,where,'missing required field '+key);
 const date=isoDay(source.date,where+'.date');
 ensure(typeof source.id==='string'&&source.id.length<=120&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(source.id)&&source.id.startsWith(date+'-')&&source.id.length>date.length+1,where+'.id','expected date-prefixed unique slug (YYYY-MM-DD-title)');
 ensure(categories.has(source.category),where+'.category','use thought, health or opportunity');
 const title=text(source.title,220,where+'.title');
 const excerpt=text(source.excerpt,420,where+'.excerpt');
 ensure(Array.isArray(source.body)&&source.body.length>=1&&source.body.length<=100,where+'.body','provide 1–100 final paragraphs; empty records and title-only drafts are excluded');
 const body=source.body.map((p,i)=>text(p,9000,where+'.body['+i+']'));
 ensure(Array.isArray(source.links)&&source.links.length<=15,where+'.links','expected a list of up to 15 sources');
 const links=source.links.map((item,i)=>verifyLink(item,where+'.links['+i+']'));
 ensure(new Set(links.map(l=>l.href)).size===links.length,where+'.links','contains duplicate source URLs');
 if(source.category!=='thought')ensure(links.length>=1,where+'.links','health and opportunity posts need a public source');
 const clean={id:source.id,category:source.category,title,date,excerpt,body,links};
 if('series'in source)clean.series=text(source.series,140,where+'.series');
 if('deadline'in source||'deadlineLabel'in source){
  ensure(source.category==='opportunity',where+'.deadline','deadlines belong to opportunity posts');
  if('deadline'in source){
   ensure(typeof source.deadline==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(source.deadline)&&Number.isFinite(Date.parse(source.deadline)),where+'.deadline','expected a valid ISO timestamp with an explicit timezone');
   isoDay(source.deadline.slice(0,10),where+'.deadline');
   clean.deadline=source.deadline;
  }
  clean.deadlineLabel=text(source.deadlineLabel,200,where+'.deadlineLabel');
 }
 if('image'in source){
  const image=source.image;
  ensure(isObj(image)&&Object.keys(image).length===2&&typeof image.src==='string'&&imagePattern.test(image.src)&&!image.src.includes('..'),where+'.image','expected alt text plus a safe local assets path');
  clean.image={src:image.src,alt:text(image.alt,300,where+'.image.alt',{allowEmpty:true})};
 }
 return clean;
}
export function verifyFeed(source){
 ensure(isObj(source)&&Object.keys(source).length===2&&source.schemaVersion===schemaVersion&&Array.isArray(source.posts)&&source.posts.length<=6000,'feed','expected schemaVersion 1 and a posts array');
 const posts=source.posts.map(verifyPost),ids=new Set(),sameDayTitles=new Set(),sameCopy=new Set();
 for(const [i,p] of posts.entries()){
  const where='post '+(i+1);
  const titleKey=[p.date,p.category,p.title.trim().replace(/\s+/g,' ').toLowerCase()].join('::');
  const copyKey=[p.category,p.title,...p.body].join(' ').replace(/\s+/g,' ').trim().toLowerCase();
  ensure(!ids.has(p.id),where,'duplicate stable id');
  ensure(!sameDayTitles.has(titleKey),where,'duplicate title in the same date and category');
  ensure(!sameCopy.has(copyKey),where,'duplicate editorial copy');
  ids.add(p.id);sameDayTitles.add(titleKey);sameCopy.add(copyKey);
 }
 return {schemaVersion,posts:posts.sort(order)};
}
export function mergeFeeds(sources){
 const merged=new Map();
 for(const source of sources){
  const feed=verifyFeed(source);
  for(const post of feed.posts){
   const previous=merged.get(post.id);
   ensure(!previous||previous.date===post.date,'merge '+post.id,'corrections must preserve the original date and stable ID');
   merged.set(post.id,post);
  }
 }
 return verifyFeed({schemaVersion,posts:[...merged.values()]});
}
function load(name){
 try{return JSON.parse(fs.readFileSync(name,'utf8'))}catch{failure('input','could not read a valid JSON feed')}
}
function safeFile(root,name){
 const base=fs.realpathSync(root);
 const input=path.resolve(base,name);
 ensure(input.startsWith(base+path.sep),'asset','path escapes source directory');
 let resolved;
 try{resolved=fs.realpathSync(input)}catch{failure('asset','referenced image file does not exist')}
 ensure(resolved.startsWith(base+path.sep)&&resolved===input&&fs.statSync(resolved).isFile()&&fs.statSync(resolved).size<=12_000_000,'asset','expected an existing local image below 12 MB without a symlink');
 return resolved;
}
/* Titles arrive in capitals, sentence case or title case. The page shows them all in title case.
   posts.json keeps the original. Acronyms keep their capitals when they are listed here, have no
   vowels (NLNG), or are written in capitals in the post's own sentences. */
const smallWords=new Set('a an and as at but by for from in into nor of on or per the to via with'.split(' '));
const acronyms=new Map('AI AIDS CAD EU HIV MBA MSc NCDC PhD STEM TB UC UK UN UNESCO UNICEF USA UTME'.split(' ').map(word=>[word.toUpperCase(),word]));
const isUpper=word=>/\p{L}/u.test(word)&&word===word.toUpperCase();
function bodyAcronyms(body){
 const upper=new Set(),other=new Set();
 for(const paragraph of body){
  const words=paragraph.match(/\p{L}+/gu)||[];
  words.forEach((word,i)=>{
   if(!isUpper(word)||word.length<2)other.add(word.toUpperCase());
   else if(word.length<=7&&![words[i-1],words[i+1]].some(near=>near&&near.length>1&&isUpper(near)))upper.add(word);
  });
 }
 return new Set([...upper].filter(word=>!other.has(word)));
}
export function displayTitle(title,body=[]){
 const allCaps=(title.match(/\p{Lu}/gu)||[]).length>(title.match(/\p{Ll}/gu)||[]).length;
 const known=allCaps?bodyAcronyms(body):new Set();
 const words=[...title.matchAll(/\p{L}[\p{L}\p{M}]*(?:['’]\p{L}+)?/gu)];
 let out='',end=0;
 words.forEach((match,i)=>{
  const gap=title.slice(end,match.index),word=match[0],upper=word.toUpperCase(),lower=word.toLowerCase();
  const next=title.slice(match.index+word.length);
  const edge=(i===0&&!/\d/.test(gap))||i===words.length-1||/[.?!:—–…“"(]/.test(gap);
  let shown;
  if(acronyms.has(upper))shown=acronyms.get(upper);
  else if(/^[$€£₦]/.test(next))shown=word;
  else if(allCaps&&isUpper(word)&&((word.length>1&&!/[AEIOUY]/.test(word))||known.has(word)))shown=word;
  else if(allCaps&&!isUpper(word))shown=word;
  else if(!edge&&smallWords.has(lower))shown=allCaps?lower:word;
  else shown=allCaps?upper[0]+lower.slice(1):word[0].toUpperCase()+word.slice(1);
  out+=gap+shown;end=match.index+word.length;
 });
 return out+title.slice(end);
}
function build(feedPath,out){
 const feed=verifyFeed(load(feedPath));
 const assets=[...new Set(feed.posts.flatMap(p=>p.image?[p.image.src]:[]))].map(name=>({name,source:safeFile(path.dirname(feedPath),name)}));
 const template=fs.readFileSync(path.join(here,'index.template.html'),'utf8');
 const payload=JSON.stringify(feed.posts.map(post=>({...post,title:displayTitle(post.title,post.body)}))).replace(/</g,'\\u003c');
 ensure(template.split('__INSIGHTS_POST_DATA__').length===2,'template','expected exactly one data insertion marker');
 ensure(out!==here&&!here.startsWith(out+path.sep),'output','use a separate output directory');
 fs.mkdirSync(out,{recursive:true});
 for(const {name,source} of assets){const dest=path.resolve(out,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest)}
 const target=path.join(out,'index.html'),pending=target+'.pending-'+process.pid;
 fs.writeFileSync(pending,template.replace('__INSIGHTS_POST_DATA__',()=>payload),'utf8');
 fs.renameSync(pending,target);
 console.log('Built Insights archive with '+feed.posts.length+' posts across '+new Set(feed.posts.map(p=>p.date.slice(0,7))).size+' months.');
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [first,...rest]=process.argv.slice(2);
  if(first==='--check'){
   const v=verifyFeed(load(path.resolve(rest[0]||defaultFeed)));
   console.log('Validated '+v.posts.length+' editorial posts.');
  }
  else if(first==='--merge'){
   const [out,...sources]=rest;
   ensure(out&&sources.length>=1,'merge','usage: node build.mjs --merge output.json input.json [input.json ...]');
   const feeds=sources.map(file=>load(path.resolve(file)));
   /* Posts that Emmanuel edited, hid or deleted in the dashboard stay as they left them. */
   const marks=fs.existsSync(defaultMarks)?load(defaultMarks):{};
   const kept=new Set([...(marks.removed||[]),...(marks.edited||[])]);
   for(const feed of feeds.slice(1))if(Array.isArray(feed.posts)){
    const skipped=feed.posts.filter(p=>kept.has(p.id)).map(p=>p.id);
    if(skipped.length)console.log('Left as set in the dashboard: '+skipped.join(', '));
    feed.posts=feed.posts.filter(p=>!kept.has(p.id));
   }
   const clean=mergeFeeds(feeds);
   const output=path.resolve(out),pending=output+'.pending-'+process.pid;
   fs.mkdirSync(path.dirname(output),{recursive:true}); fs.writeFileSync(pending,JSON.stringify(clean,null,2)+'\n','utf8');fs.renameSync(pending,output);
   console.log('Merged '+clean.posts.length+' distinct editorial posts.');
  }
  else{
   const out=path.resolve(rest[0]||defaultOutput);
   build(path.resolve(first||defaultFeed),out);
   /* The homepage shows the newest posts, so publishing posts refreshes it too. */
   if(out===defaultOutput)execFileSync(process.execPath,[path.resolve(here,'../build-homepage.mjs')],{stdio:'inherit'});
  }
 }catch(error){console.error('Archive not changed: '+error.message);process.exitCode=1}
}
