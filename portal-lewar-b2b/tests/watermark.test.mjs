import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

test('Watermarks follow the authenticated viewer and clear when the session ends',()=>{
 const props=new Map(),body={dataset:{},style:{setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)}};
 const context=vm.createContext({document:{body,getElementById:()=>null},window:{},encodeURIComponent,Object,String,Math});
 vm.runInContext(fs.readFileSync(new URL('../watermark.js',import.meta.url),'utf8'),context);
 const watermark=context.window.LewarWatermark;
 const visible=()=>decodeURIComponent(props.get('--lewar-watermark-image')||'');
 watermark.setIdentity('EXCLUSIVO PARA CITY ENSERES');
 assert.equal(body.dataset.lewarWatermarked,'true');assert(visible().includes('CITY ENSERES'));
 watermark.setIdentity('EXCLUSIVO PARA MUEBLERIA NOVOA INC.');
 assert(visible().includes('MUEBLERIA NOVOA INC.'));assert(!visible().includes('CITY ENSERES'));
 watermark.setIdentity('VENDEDOR LUIS DONATE');
 assert(visible().includes('VENDEDOR LUIS DONATE'));assert(!visible().includes('NOVOA'));
 watermark.setIdentity('EXCLUSIVO PARA A & B <script>');
 assert(visible().includes('A &amp; B &lt;script&gt;'));assert(!visible().includes('<script>'));
 watermark.clear();assert.equal(body.dataset.lewarWatermarked,undefined);assert.equal(visible(),'');
});

