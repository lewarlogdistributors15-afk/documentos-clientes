(function(){
  'use strict';
  const body=document.body;
  const printLayers=[];
  let currentLabel='';
  const normalize=value=>typeof value==='string'?value.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,220):'';
  const xml=value=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
  function wrap(label){
    const lines=[];
    for(const word of label.split(' ')){
      if(!lines.length||lines[lines.length-1].length+word.length+1>38)lines.push(word);
      else lines[lines.length-1]+=' '+word;
    }
    return lines;
  }
  function svgFor(label){
    const lines=wrap(label);
    const fontSize=lines.some(line=>line.length>38)?Math.max(8,13*38/Math.max(...lines.map(line=>line.length))):13;
    const text=lines.map((line,i)=>'<tspan x="16" dy="'+(i?17:0)+'">'+xml(line)+'</tspan>').join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" width="330" height="230" viewBox="0 0 330 230"><text x="16" y="95" transform="rotate(-13 165 115)" fill="#aeb8c5" font-family="Arial, sans-serif" font-size="'+fontSize+'" font-weight="700">'+text+'</text></svg>';
  }
  function makePrintLayer(parent,kind){
    if(!parent)return;
    const layer=document.createElement('div');
    layer.className='lewar-print-watermark '+kind;
    layer.setAttribute('aria-hidden','true');
    for(let index=0;index<10;index++){
      const text=document.createElement('span');
      layer.appendChild(text);
    }
    parent.appendChild(layer);printLayers.push(layer);
  }
  makePrintLayer(document.getElementById('app'),'lewar-print-general');
  makePrintLayer(document.getElementById('view-account'),'lewar-print-account');
  function setIdentity(value){
    const label=normalize(value);
    if(label===currentLabel)return;
    currentLabel=label;
    if(label){
      body.dataset.lewarWatermarked='true';
      body.style.setProperty('--lewar-watermark-image','url("data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svgFor(label))+'")');
    }else{
      delete body.dataset.lewarWatermarked;
      body.style.removeProperty('--lewar-watermark-image');
    }
    for(const layer of printLayers)for(const node of layer.children)node.textContent=label;
  }
  window.LewarWatermark=Object.freeze({setIdentity,clear:()=>setIdentity('')});
})();
