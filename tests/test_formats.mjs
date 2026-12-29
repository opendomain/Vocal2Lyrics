import assert from 'node:assert/strict';
import {parseClock,clock,normalize,exportText,shifted} from '../formats.js';
const p={title:'Test',lines:[{start:59.999,end:62,text:'Test line',words:[{start:60,end:61,text:'Test'}]},{start:5,end:6,text:'Earlier',words:[]}]};
assert.equal(clock(59.9999,'srt'),'00:01:00,000');
assert.equal(clock(3599.9999,'lrc'),'[60:00.00]'.slice(1,-1));
assert.equal(normalize(p).lines[0].text,'Earlier');
assert.equal(exportText(p,'txt'),'Earlier\nTest line\n');
assert.match(exportText(p,'lrc'),/\[00:05.00\]Earlier/);
assert.match(exportText(p,'srt'),/1\n00:00:05,000 --> 00:00:06,000/);
assert.match(exportText(p,'vtt'),/^WEBVTT\n\n00:00:05.000/);
assert.equal(JSON.parse(exportText(p,'json')).lines[1].words.length,1);
assert.equal(shifted(normalize(p).lines,1)[1].words[0].start,61);
assert.throws(()=>shifted(normalize(p).lines,-6));
assert.throws(()=>normalize({lines:[{start:2,end:1,text:'bad'}]}));
// Typed times accept common notations and reject the rest.
for(const [text,seconds] of [['01:02.50',62.5],['1:02.5',62.5],['00:01:02,500',62.5],[' 62.5 ',62.5],['0',0]])assert.equal(parseClock(text),seconds,text);
for(const text of ['','abc','1:75','1:60:00','-1','1:2:3:4','1.2.3'])assert.ok(Number.isNaN(parseClock(text)),text);
assert.equal(parseClock(clock(754.32,'lrc')),754.32);
// Standard LRC: ID tags, then [mm:ss.xx] lines. Enhanced LRC adds <mm:ss.xx> word tags.
const song={title:'My [demo] song',duration:125.4,lines:[{start:1.5,end:3.4,text:'Rock & roll <3',words:[{text:' Rock',start:1.5,end:2},{text:' &',start:2,end:2.2},{text:' roll',start:2.2,end:3},{text:' <3',start:3,end:3.4}]},{start:61,end:62,text:'No words timed',words:[]}]};
assert.equal(exportText(song,'lrc'),'[ti:My demo song]\n[length:02:05]\n[00:01.50]Rock & roll <3\n[01:01.00]No words timed\n');
assert.equal(exportText(song,'elrc').split('\n')[2],'[00:01.50]<00:01.50>Rock <00:02.00>& <00:02.20>roll <00:03.00><3<00:03.40>');
assert.equal(exportText(song,'elrc').split('\n')[3],'[01:01.00]No words timed');
assert.match(exportText({lines:[{start:0,end:1,text:'你好',words:[{text:'你',start:0,end:.5},{text:'好',start:.5,end:1}]}]},'elrc'),/^\[00:00\.00\]<00:00\.00>你<00:00\.50>好<00:01\.00>$/m);
assert.match(exportText(song,'vtt'),/Rock &amp; roll &lt;3/);
assert.match(exportText(song,'srt'),/Rock & roll <3/);
console.log('Format, typed time and timestamp checks passed.');
