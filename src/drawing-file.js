'use strict';

// Update a closed drawing without opening a tab or asking Excalidraw to
// regenerate unrelated image links, text sections, previews or attachments.
function updateDrawingFile(text,file,ea,changes,forward,update) {
  if (file.extension==='excalidraw') {
    const scene=JSON.parse(text);
    scene.elements=update(scene.elements,changes,forward);
    return JSON.stringify(scene,null,2)+(text.endsWith('\n')?'\n':'');
  }
  const block=/^(#{1,2} Drawing[ \t]*\r?\n(?:[ \t]*\r?\n)*```(compressed-json|json)[ \t]*\r?\n)([\s\S]*?)(\r?\n```[ \t]*(?=\r?$))/m.exec(text);
  if (!block) throw Error('无法定位 Excalidraw 场景 '+file.path);
  const compressed=block[2]==='compressed-json';
  const scene=JSON.parse(compressed?ea.decompressFromBase64(block[3].replace(/\s/g,'')):block[3]);
  const ids=new Map(changes.filter(c=>c.guard.type==='image').map(c=>[c.id,c]));
  // Markdown Element Links and the embedded JSON describe the same elements.
  const prefix=text.slice(0,block.index).replace(/(^#{1,2} Element Links[ \t]*\r?\n)([\s\S]*?)(?=^#{1,2} |^%%|(?![\s\S]))/m,
    (_,heading,lines)=>heading+lines.replace(/^([^:\s]+):([ \t]*)([^\r\n]+?)([ \t]*\r?)$/gm,(line,id,space,link,tail)=>{
      const c=ids.get(id);
      if(!c)return line;
      if(link!==(forward?c.before:c.after).link)throw Error('Excalidraw 选区链接已变化 '+id);
      const e=scene.elements.find(e=>e.id===id);
      if(e&&!e.link)e.link=link;
      return id+':'+space+(forward?c.after:c.before).link+tail;
    }));
  scene.elements=update(scene.elements,changes,forward);
  let payload=JSON.stringify(scene,null,compressed?undefined:2);
  if(compressed)payload=ea.compressToBase64(payload).match(/.{1,256}/g).join('\n');
  if(block[1].includes('\r\n'))payload=payload.replace(/\n/g,'\r\n');
  return prefix+block[1]+payload+block[4]+text.slice(block.index+block[0].length);
}
module.exports={updateDrawingFile};
