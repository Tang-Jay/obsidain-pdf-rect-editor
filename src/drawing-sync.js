'use strict';
const {parseLink}=require('./core');
const {resizeSelection}=require('./excalidraw');
const {cropMatchesRect}=require('./drawing-links');
const {updateDrawingFile}=require('./drawing-file');

function drawingViews(app,file) {
  return app.workspace.getLeavesOfType('excalidraw').map(l=>l.view).filter(v=>v.file===file);
}

function sameFields(element,fields) {
  return element && Object.entries(fields).every(([key,value])=>
    key==='crop' && value ? Object.keys(value).every(k=>element.crop?.[k]===value[k]) :
    key==='frameId' ? (element.frameId??null)===(value??null) : element[key]===value);
}

function drawingChanges(elements,pdf,old,rect,page,resolve,assetPath) {
  const byId=new Map(elements.filter(e=>!e.isDeleted).map(e=>[e.id,e]));
  const members=new Map();
  for (const e of byId.values()) if (e.frameId) members.set(e.frameId,(members.get(e.frameId)||0)+1);
  const changes=[];
  for (const image of byId.values()) {
    if (image.type!=='image'||!image.crop||!image.link) continue;
    let link;
    try { link=parseLink(image.link); } catch { continue; }
    if (link.page!==old.page || resolve(link.path)?.path!==pdf.path) continue;
    const exact=link.rect.every((v,i)=>v===old.rect[i]);
    const rounded=link.rect.every((v,i)=>v===Math.round(old.rect[i]));
    if (!exact && !(rounded&&cropMatchesRect(image,old.rect))) continue;
    const props=image.customData?.pdfPageViewProps;
    const asset=assetPath(image.fileId);
    if (asset ? asset!==pdf.path : !props) continue;
    if (!page?.getViewport) throw Error('PDF 页面尚未加载。');
    const viewport=page.getViewport({scale:1,rotation:props?.rotate??page.rotate});
    const parent=byId.get(image.frameId);
    const frame=parent?.type==='frame'&&!image.angle&&!parent.angle&&members.get(parent.id)===1?parent:null;
    const resized=resizeSelection(image,frame,rect,viewport,true);
    const fields=e=>({link:e.link,crop:{...e.crop},width:e.width,height:e.height});
    changes.push({id:image.id,guard:{type:'image',fileId:image.fileId,frameId:image.frameId},
      before:fields(image),after:fields(resized.image)});
    if (frame && (frame.width!==resized.frame.width || frame.height!==resized.frame.height))
      changes.push({id:frame.id,guard:{type:'frame'},child:image.id,
        before:{width:frame.width,height:frame.height},after:{width:resized.frame.width,height:resized.frame.height}});
  }
  return changes;
}

async function drawingPlans(app,pdf,old,rect,page) {
  const ea=app.plugins?.plugins?.['obsidian-excalidraw-plugin']?.ea;
  if (!ea) return [];
  const plans=[];
  for (const file of app.vault.getFiles().filter(f=>ea.isExcalidrawFile(f))) {
    const view=drawingViews(app,file).find(v=>v.excalidrawAPI);
    let elements;
    if (view) elements=view.excalidrawAPI.getSceneElements();
    else {
      const text=await app.vault.cachedRead(file);
      // Markdown drawings list their PDF assets outside the compressed scene.
      if (/^#{1,2} Embedded Files\s*$/m.test(text) && !text.toLowerCase().includes(pdf.name.toLowerCase())) continue;
      elements=(await ea.getSceneFromFile(file))?.elements;
      if (!elements) throw Error('无法读取 Excalidraw 图纸 '+file.path);
    }
    const changes=drawingChanges(elements,pdf,old,rect,page,
      path=>app.metadataCache.getFirstLinkpathDest(path,file.path),
      id=>view?.excalidrawData?.getFile(id)?.file?.path ?? ea.getPathForImageFileId?.(id));
    if (changes.length) plans.push({kind:'drawing',file,changes});
  }
  return plans;
}

function checkScene(elements,changes,forward) {
  const byId=new Map(elements.filter(e=>!e.isDeleted).map(e=>[e.id,e]));
  for (const c of changes) {
    const e=byId.get(c.id);
    const expected={...c.guard,...(forward?c.before:c.after)};
    if (!sameFields(e,expected)) {
      const field=Object.keys(expected).find(k=>!sameFields(e,{[k]:expected[k]}));
      throw Error('Excalidraw 元素 '+c.id+' 的 '+field+' 已变化。');
    }
    if (c.child && (byId.get(c.child)?.frameId!==c.id ||
        [...byId.values()].some(e=>e.frameId===c.id&&e.id!==c.child)))
      throw Error('Excalidraw 画框内的元素已更改。');
  }
}

function updateElements(elements,changes,forward) {
  checkScene(elements,changes,forward);
  const fields=new Map(changes.map(c=>[c.id,forward?c.after:c.before]));
  return elements.map(e=>fields.has(e.id)?{
    ...e,...fields.get(e.id),version:e.version+1,versionNonce:Math.floor(Math.random()*2147483647),updated:Date.now()
  }:e);
}
function changeScene(view,changes,forward) {
  const api=view.excalidrawAPI;
  const elements=api.getSceneElementsIncludingDeleted?.()??api.getSceneElements();
  api.updateScene({captureUpdate:'NEVER',elements:updateElements(elements,changes,forward)});
}
async function applyDrawing(app,{file,changes},forward,prepareView) {
  const ea=app.plugins?.plugins?.['obsidian-excalidraw-plugin']?.ea;
  if (!ea) throw Error('请启用 Excalidraw 插件以同步 '+file.path);
  const views=drawingViews(app,file);
  if (!views.length) {
    await app.vault.process(file,text=>{
      if(drawingViews(app,file).length)throw Error('Excalidraw 图纸正在打开，请重试。');
      const editors=app.workspace.getLeavesOfType('markdown').map(l=>l.view).filter(v=>v.file===file&&v.getMode?.()==='source');
      if(editors.some(v=>v.editor.getValue()!==text))throw Error('Excalidraw 源码有未保存编辑，请稍后重试。');
      return updateDrawingFile(text,file,ea,changes,forward,updateElements);
    });
    return;
  }
  for (const v of views) {
    for (let i=0;i<200 && v.file===file && (!v.excalidrawAPI||v.isLoaded===false);i++)
      await new Promise(resolve=>setTimeout(resolve,50));
    if (v.file!==file||!v.excalidrawAPI||v.isLoaded===false) throw Error('Excalidraw 图纸尚未就绪 '+file.path);
    prepareView?.(v);
  }
  const scenes=views.map(v=>v.excalidrawAPI.getSceneElements());
  if (scenes.slice(1).some(scene=>JSON.stringify(scene)!==JSON.stringify(scenes[0])))
    throw Error('同一 Excalidraw 图纸的窗口有不同的未保存修改。');
  const changed=[];
  try {
    for (const v of views) { changeScene(v,changes,forward); changed.push(v); }
    // Wait for an in-flight autosave, then verify the serialized scene (a busy
    // Excalidraw view can resolve forceSave without actually writing).
    await views[0].forceSave(true,true);
    checkScene((await ea.getSceneFromFile(file)).elements,changes,!forward);
  } catch (e) {
    for (const v of changed.reverse()) changeScene(v,changes,!forward);
    if (changed.length) await views[0].forceSave(true,true);
    throw e;
  }
}

module.exports={drawingPlans,applyDrawing,drawingChanges};
