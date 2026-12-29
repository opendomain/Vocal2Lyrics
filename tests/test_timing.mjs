import assert from 'node:assert/strict';
import {makeLines,retime,moveEdge} from '../timing.js';
let r=makeLines({chunks:[{text:' Hello',timestamp:[0,.5]},{text:' world!',timestamp:[.6,1]},{text:' Next',timestamp:[3,4]}]},5,true);
assert.equal(r.lines.length,2);
assert.equal(r.lines[0].text,'Hello world!');
assert.equal(r.lines[0].words.length,2);
assert.equal(r.lines[1].start,3);
r=makeLines({chunks:[{text:' Hello',timestamp:[0,null]},{text:' next',timestamp:[2,3]}]},5,true);
assert.ok(r.warning);assert.equal(r.lines[0].words.length,0);
r=makeLines({chunks:[{text:'Lyrics',timestamp:[1,null]}]},4,false);
assert.equal(r.lines[0].end,4);assert.equal(r.lines[0].words.length,0);
r=makeLines({text:'Unknown timing'},4,true);assert.ok(r.warning);assert.equal(r.lines[0].end,4);
assert.deepEqual(makeLines({text:''},4,true).lines,[]);
assert.throws(()=>makeLines({},0,true));
r=makeLines({chunks:[{text:'你好',timestamp:[0,.5]},{text:'世界',timestamp:[.5,1]}]},2,true);
assert.equal(r.lines[0].text,'你好世界');
// Correcting lyrics keeps word timing.
const w=(text,start,end)=>({text,start,end}), heard=[w(' Carry',8,8.4),w(' the',8.4,8.6),w(' home',8.6,9),w(' word',9,9.5),w(' now',9.6,10)];
const fix=text=>retime(heard,text,8,10), brief=ws=>ws.map(x=>x.text.trim()+'@'+x.start.toFixed(2)+'-'+x.end.toFixed(2)).join(' ');
const valid=(ws,text)=>{assert.equal(ws.map(x=>x.text).join('').trim(),text);ws.forEach((x,i)=>{assert.ok(x.end>x.start&&x.start>=8-1e-9&&x.end<=10+1e-9);if(i)assert.ok(x.start>=ws[i-1].end-1e-9)})};
assert.equal(fix('Carry the home word now'),heard);
assert.equal(brief(fix('Bury the home word now')),'Bury@8.00-8.40 the@8.40-8.60 home@8.60-9.00 word@9.00-9.50 now@9.60-10.00');
assert.equal(brief(fix('Carry the homeward now')),'Carry@8.00-8.40 the@8.40-8.60 homeward@8.60-9.50 now@9.60-10.00');
assert.equal(brief(fix('Carry home word now')),'Carry@8.00-8.40 home@8.60-9.00 word@9.00-9.50 now@9.60-10.00');
for(const text of ['Oh Carry the home word now','Carry the home word now again','Carry all the sweet home words right now','x','completely different line of lyrics with more words'])valid(fix(text),text);
assert.deepEqual(fix('  '),[]);assert.deepEqual(retime([],'New text',0,1),[]);
r=retime([w('你好',0,1),w('世界',1,2)],'你们世界',0,2);assert.equal(brief(r),'你@0.00-0.50 们@0.50-1.00 世@1.00-1.50 界@1.50-2.00');
// Moving a line edge keeps the other words in place.
const line={start:8,end:10,text:'',words:heard};
assert.equal(brief(moveEdge(line,'start',8.2).words),'Carry@8.20-8.40 the@8.40-8.60 home@8.60-9.00 word@9.00-9.50 now@9.60-10.00');
assert.equal(moveEdge(line,'start',7).words[0].start,7);assert.equal(moveEdge(line,'end',11).words.at(-1).end,11);
for(const [field,value] of [['start',9.2],['end',8.5]]){const m=moveEdge(line,field,value);assert.equal(m.words.length,5);assert.ok(m.words.every(x=>x.end>x.start&&x.start>=m.start&&x.end<=m.end))}
console.log('Timestamp conversion and correction checks passed.');
