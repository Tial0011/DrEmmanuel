import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {displayTitle,mergeFeeds,verifyFeed} from './build.mjs';
import {latestPosts,testimonials} from '../homepage-content.mjs';
const template=fs.readFileSync(new URL('./index.template.html',import.meta.url),'utf8');
assert.match(template,/<h1 id="insights-title" class="visually-hidden">Insights<\/h1>/);
assert.match(template,/class="count visually-hidden"/);
assert.match(template,/<details class="mobile-filter">/);
assert.match(template,/class="mobile-filter__menu"/);
assert.match(template,/data-mobile-filter="opportunity"/);
assert.match(template,/mobileFilterOptions\)option\.addEventListener\("click"/);
assert.match(template,/e\.key==="Escape"/);
assert.doesNotMatch(template,/id="filter-select"|filterSelect|<select\b/);
assert.match(template,/month-year__links/);
assert.match(template,/monthJumps\.addEventListener\("click"/);
assert.match(template,/state\.month==="all"\?matchingPosts/);
assert.match(template,/month-title--"\+month\.slice\(5,7\)/);
assert.match(template,/class="footer__socials"/);
assert.match(template,/fonts\.googleapis\.com\/css2\?family=Fraunces/);
assert.match(template,/post\.category==="thought"/);
assert.match(template,/thought-feature/);
assert.match(template,/src="\.\.\/js\/share-thought\.js[^]*const postData=/);
assert.match(template,/root\.append\(window\.thoughtShare\(post\)\)/);
assert.match(template,/function appendHealthBody\(post,text\)/);
assert.match(template,/health-steps/);
assert.match(template,/health-warning/);
assert.match(template,/function appendOpportunityBody\(post,text\)/);
assert.match(template,/opportunity-section__title/);
assert.match(template,/function opportunityStatus\(post,status,reminder\)/);
assert.match(template,/opportunity-deadline__badge/);
assert.match(template,/function ensureArchiveBackEntry\(\)/);
assert.doesNotMatch(template,/Owner-review copy/);
assert.doesNotMatch(template,/Thoughts for the day, useful health information and opportunities/);
assert.doesNotMatch(template,/All dates in WAT|class="browse-head"/);
assert.doesNotMatch(template,/Back to posts|data-home/);
assert.doesNotMatch(template,/Private staging preview|awaiting owner\/editor review|Your reading list/);
assert.match(template,/<header class="navbar">/);
assert.match(template,/id="mobile-menu"/);
assert.match(template,/id="post-search"/);
assert.match(template,/"back","All posts"/);
assert.match(template,/rel="canonical" href="https:\/\/dremmanuelowolabi\.com\/insights\/"/);
assert.match(template,/property="og:title"/);
assert.doesNotMatch(template,/noindex|design preview|archive preview/i);
assert.doesNotMatch(template,/[←→↑↓↗]/);
assert.doesNotMatch(template,/title-accent/);
for(const [from,to,body] of [
 ['YOU CANNOT KNOW SOMEONE\'S HIV STATUS BY LOOKING AT THEM','You Cannot Know Someone\'s HIV Status by Looking at Them'],
 ['US$5,000 SEED CAPITAL FOR AFRICAN ENTREPRENEURS','US$5,000 Seed Capital for African Entrepreneurs'],
 ['THE MAN WHO FELT FINE — UNTIL HIS BLOOD PRESSURE WAS CHECKED','The Man Who Felt Fine — Until His Blood Pressure Was Checked'],
 ['NLNG UNDERGRADUATE SCHOLARSHIP SCHEME 2026/2027','NLNG Undergraduate Scholarship Scheme 2026/2027'],
 ['FULLY FUNDED OXFORD PhD SCHOLARSHIPS','Fully Funded Oxford PhD Scholarships'],
 ['WHAT THE WHO ADVISES','What the WHO Advises',['The WHO recommends vaccination.']],
 ['STUDY WITH IBRO IN KENYA','Study with IBRO in Kenya',['Apply to IBRO by Friday.']],
 ['€30,500 IN FELLOWSHIP ALLOWANCES','€30,500 in Fellowship Allowances'],
 ['Do the small assignment well','Do the Small Assignment Well'],
 ['Commit the New Year to God','Commit the New Year to God'],
])assert.equal(displayTitle(from,body),to);
const wrap=posts=>({schemaVersion:1,posts});
const thought={id:'2026-11-24-test-thought',category:'thought',title:'Test thought',date:'2026-11-24',excerpt:'One excerpt',body:['One body paragraph.'],links:[]};
const health={id:'2026-10-22-test-health',category:'health',title:'Test health',date:'2026-10-22',excerpt:'A second excerpt',body:['A second body paragraph.'],links:[{label:'Example source',href:'https://example.org/reference'}]};
const opportunity={...health,id:'2026-11-23-test-opportunity',date:'2026-11-23',category:'opportunity',deadline:'2026-12-22T05:59:00+01:00',deadlineLabel:'22 December 2026, 5:59 am WAT'};
assert.deepEqual(verifyFeed(wrap([health,thought,opportunity])).posts.map(p=>p.id),[thought.id,opportunity.id,health.id]);
assert.throws(()=>verifyFeed(wrap([thought,thought])),/duplicate stable id/);
assert.throws(()=>verifyFeed(wrap([thought,{...thought,id:'2026-11-24-different'}])),/duplicate title/);
assert.throws(()=>verifyFeed(wrap([thought,{...thought,date:'2026-11-25',id:'2026-11-25-repeat'}])),/duplicate editorial copy/);
assert.throws(()=>verifyFeed(wrap([{...thought,draft:true}])),/unexpected field/);
assert.throws(()=>verifyFeed(wrap([{...thought,body:['System prompt: not publishable']} ])),/raw chat/);
assert.throws(()=>verifyFeed(wrap([{...thought,body:['email test@example.org']} ])),/contact/);
assert.throws(()=>verifyFeed(wrap([{...thought,body:[]} ])),/final paragraphs/);
assert.throws(()=>verifyFeed(wrap([{...health,links:[]} ])),/public source/);
assert.throws(()=>verifyFeed(wrap([{...health,links:[{label:'Chat',href:'https://chatgpt.com/c/local'}]} ])),/private workspace/);
assert.throws(()=>verifyFeed(wrap([{...health,links:[{label:'Signed attachment',href:'https://example.com/a?token=abc'}]} ])),/credential-bearing/);
assert.throws(()=>verifyFeed(wrap([{...health,date:'2026-02-31'} ])),/invalid calendar/);
assert.throws(()=>verifyFeed(wrap([{...opportunity,deadline:'2026-12-22T05:59:00'} ])),/explicit timezone/);
assert.throws(()=>verifyFeed(wrap([{...thought,image:{src:'../private.jpg',alt:'Photo'}} ])),/safe local/);
assert.equal(mergeFeeds([wrap([thought]),wrap([thought])]).posts.length,1);
const corrected={...thought,title:'Corrected thought',excerpt:'Corrected excerpt',body:['Corrected body.']};
assert.deepEqual(mergeFeeds([wrap([thought]),wrap([corrected])]).posts,[corrected]);
assert.throws(()=>mergeFeeds([wrap([thought]),wrap([{...corrected,date:'2026-11-25'}])]),/date-prefixed unique slug/);
assert.throws(()=>mergeFeeds([wrap([thought]),wrap([{...thought,date:'2026-11-25',id:'2026-11-25-test-thought'}])]),/duplicate editorial copy|original date/);

const home=latestPosts([health,{...thought,id:'2026-11-20-old',date:'2026-11-20',title:'Old thought'},thought,{...opportunity,title:'Grants <B>'}]);
assert.match(home.date,/datetime="2026-11-24">Tuesday,? 24 November 2026</);
assert.deepEqual([...home.posts.matchAll(/#post\/([^"]+)/g)].map(m=>m[1]),[thought.id,health.id,opportunity.id]);
assert.match(home.posts,/Health, 22 October 2026</);
assert.match(home.posts,/Grants &#60;B&#62;/);
assert.equal(testimonials([]),'');
assert.throws(()=>testimonials([{quote:'Kind',name:'Ada',role:'Mentee'}]),/permission/);
assert.match(testimonials([{quote:'Kind',name:'Ada',role:'Mentee',permission:true}]),/<strong>Ada<\/strong><span>Mentee</);

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'insights-merge-test-'));
try{
 const canonical=path.join(temp,'posts.json');
 const invalid=path.join(temp,'invalid.json');
 const preview=path.join(temp,'insights','index.html');
 fs.writeFileSync(canonical,JSON.stringify(wrap([thought])));
 fs.writeFileSync(invalid,JSON.stringify(wrap([{...thought,body:[]}])));
 fs.mkdirSync(path.dirname(preview),{recursive:true});
 fs.writeFileSync(preview,'last-good-preview');
 assert.throws(()=>execFileSync(process.execPath,[path.join(path.dirname(fileURLToPath(import.meta.url)),'build.mjs'),'--merge',canonical,canonical,invalid],{stdio:'ignore'}));
 assert.throws(()=>execFileSync(process.execPath,[path.join(path.dirname(fileURLToPath(import.meta.url)),'build.mjs'),invalid,path.dirname(preview)],{stdio:'ignore'}));
 /* The morning run must not undo what was edited or removed in the dashboard. */
 const marks=path.join(temp,'dashboard.json'),edition=path.join(temp,'edition.json'),merged=path.join(temp,'merged.json');
 fs.writeFileSync(marks,JSON.stringify({edited:[thought.id],removed:[health.id]}));
 fs.writeFileSync(edition,JSON.stringify(wrap([corrected,health,opportunity])));
 execFileSync(process.execPath,[path.join(path.dirname(fileURLToPath(import.meta.url)),'build.mjs'),'--merge',merged,canonical,edition],{stdio:'ignore',env:{...process.env,DASHBOARD_MARKS:marks}});
 assert.deepEqual(JSON.parse(fs.readFileSync(merged,'utf8')).posts.map(p=>p.id),[thought.id,opportunity.id]);
 assert.equal(JSON.parse(fs.readFileSync(merged,'utf8')).posts[0].body[0],thought.body[0]);
 assert.deepEqual(JSON.parse(fs.readFileSync(canonical,'utf8')),wrap([thought]));
 assert.equal(fs.readFileSync(preview,'utf8'),'last-good-preview');
}finally{
 fs.rmSync(temp,{recursive:true,force:true});
}

console.log('Insights layout, validation, merge and atomicity checks passed.');
