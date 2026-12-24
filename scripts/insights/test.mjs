import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mergeFeeds,verifyFeed} from './build.mjs';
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
 assert.deepEqual(JSON.parse(fs.readFileSync(canonical,'utf8')),wrap([thought]));
 assert.equal(fs.readFileSync(preview,'utf8'),'last-good-preview');
}finally{
 fs.rmSync(temp,{recursive:true,force:true});
}

console.log('22 validation, merge and atomicity tests passed.');
