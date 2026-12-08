'use strict';
const {parseLink,updateRect}=require('./core');
const {drawingPlans,applyDrawing}=require('./drawing-sync');

function changedLinks(doc,from,to) {
  const start=doc.lineAt(from).from;
  const text=doc.sliceString(start,doc.lineAt(to).to);
  const links=[];
  for (const m of text.matchAll(/!?\[\[[^\]\n]+\]\]/g)) {
    const offset=start+m.index;
    if (offset<=to && offset+m[0].length>=from) links.push(m[0]);
  }
  return links;
}

// A Canvas may use a vault path, a short wikilink or a different display width.
function collectChanges(nodes, file, pdf, oldLink, rect, resolve) {
  function rewrite(raw) {
    let link;
    try { link=parseLink(raw); } catch { return raw; }
    if (link.page!==oldLink.page || !link.rect.every((v,i)=>v===oldLink.rect[i])) return raw;
    return resolve(link.path,file.path)?.path===pdf.path ? updateRect(raw,rect) : raw;
  }
  const changes=[];
  for (const n of nodes) {
    let field, after;
    if (n.type==='text' && n.text?.includes('rect=')) {
      field='text';
      after=n.text.replace(/!?\[\[[^\]\n]+\]\]/g,rewrite);
    } else if (n.type==='file' && n.file===pdf.path && n.subpath?.includes('rect=')) {
      field='subpath';
      const raw=rewrite('[['+n.file+n.subpath+']]');
      after=raw.slice(2+n.file.length,-2);
    } else continue;
    if (n[field]!==after) changes.push({id:n.id,field,before:n[field],after,targetFile:n.file});
  }
  return changes;
}

function replacements(nodes,changes,forward) {
  const byID=new Map(nodes.map(n=>[n.id,n]));
  return changes.map(change=>{
    const n=byID.get(change.id),{field,before,after}=change;
    if (!n || n.file!==change.targetFile || n[field] !== (forward?before:after))
      throw Error('Canvas 卡片内容已变化，请重新核对选区。');
    return {...n,[field]:forward?after:before};
  });
}

class CanvasSync {
  constructor(app,prepareView) {
    this.prepareView=prepareView;
    this.app=app;
    this.pending=Promise.resolve();
    this.history=new WeakMap();
  }
  enqueue(action) {
    const job=this.pending.then(action);
    this.pending=job.catch(()=>{});
    return job;
  }
  views(file) {
    return this.app.workspace.getLeavesOfType('canvas').map(l=>l.view)
      .filter(v=>v.file===file && v.canvas?.getData);
  }
  async plan(file,raw,next,page) {
    const old=parseLink(raw), rect=parseLink(next).rect;
    const resolve=(path,source)=>this.app.metadataCache.getFirstLinkpathDest(path,source);
    const pdf=resolve(old.path,file.path);
    if (!pdf) throw Error('无法定位所编辑选区的 PDF。');
    const plans=[];
    for (const canvas of this.app.vault.getFiles().filter(f=>f.extension==='canvas')) {
      const view=this.views(canvas)[0];
      let nodes;
      if (view) nodes=view.canvas.getData().nodes;
      else {
        const content=await this.app.vault.cachedRead(canvas);
        if (!content.includes('rect=') || !content.includes(pdf.name)) continue;
        nodes=JSON.parse(content).nodes;
      }
      const changes=collectChanges(nodes||[],canvas,pdf,old,rect,resolve);
      if (changes.length) plans.push({file:canvas,changes});
    }
    return plans.concat(await drawingPlans(this.app,pdf,old,rect,page));
  }
  async apply(plan,forward) {
    if (plan.kind==='drawing') return applyDrawing(this.app,plan,forward,this.prepareView);
    const {file,changes}=plan;
    const views=this.views(file);
    if (views.length) {
      // Validate all open copies before changing any node. Save via the live view
      // so unsaved positions, edges and plugin fields are included.
      const snapshots=views.map(v=>v.canvas.getData());
      if (snapshots.slice(1).some(d=>JSON.stringify(d)!==JSON.stringify(snapshots[0])))
        throw Error('同一 Canvas 的两个窗口有不同的未保存内容。');
      const updates=replacements(snapshots[0].nodes,changes,forward);
      const touched=[];
      try {
        for (const v of views) {
          for (const [i,data] of updates.entries()) {
            const node=v.canvas.nodes.get(data.id);
            touched.push([node,changes[i]]);
            node.setData(data);
          }
          v.canvas.requestSave();
        }
        await views[0].save();
      } catch (e) {
        for (const [node,change] of touched.reverse()) {
          if (node.getData()[change.field]===(forward?change.after:change.before))
            node.setData({...node.getData(),[change.field]:forward?change.before:change.after});
        }
        for (const v of views) v.canvas.requestSave();
        throw e;
      }
      return;
    }
    await this.app.vault.process(file,text=>{
      if (this.views(file).length) throw Error('Canvas 正在打开，请重试。');
      const data=JSON.parse(text), updates=replacements(data.nodes,changes,forward);
      const byID=new Map(updates.map(n=>[n.id,n]));
      // Preserve Obsidian's compact one-object-per-line format when possible.
      const originals=new Map(data.nodes.filter(n=>byID.has(n.id)).map(n=>[JSON.stringify(n),byID.get(n.id)]));
      const result=text.replace(/^(\s*)(\{[^\n]*\})(,?)([ \t]*)$/gm,(line,space,token,comma,tail)=>
        originals.has(token)?space+JSON.stringify(originals.get(token))+comma+tail:line);
      data.nodes=data.nodes.map(n=>byID.get(n.id)||n);
      if (JSON.stringify(JSON.parse(result))===JSON.stringify(data)) return result;
      return JSON.stringify(data,null,'\t')+(text.endsWith('\n')?'\n':'');
    });
  }
  async transaction(plans,forward,writeSource) {
    const applied=[];
    try {
      for (const plan of plans) {
        await this.apply(plan,forward);
        applied.push(plan);
      }
      await writeSource();
    } catch (e) {
      const failed=[];
      for (const plan of applied.reverse()) {
        try { await this.apply(plan,!forward); } catch { failed.push(plan.file.path); }
      }
      if (failed.length) throw Error(e.message+'；请核对未能恢复的画布：'+failed.join('、'));
      throw e;
    }
  }
  save(file,raw,next,writeSource,page) {
    return this.enqueue(async()=>{
      const plans=await this.plan(file,raw,next,page);
      const record={raw,next,plans,forward:true};
      await this.transaction(plans,true,writeSource);
      if (plans.length) {
        const history=this.history.get(file)||[];
        history.push(record);
        this.history.set(file,history.slice(-100));
      }
      return record;
    });
  }
  undo(record,writeSource) {
    return this.enqueue(async()=>{
      await this.transaction(record.forward?record.plans:[],false,writeSource);
      record.forward=false;
    });
  }
  // Markdown's own undo/redo has already changed the source editor. Only
  // reverse the exact Canvas fields touched by this plugin edit.
  editorHistory(file,changes,forward) {
    return this.enqueue(async()=>{
      const records=this.history.get(file)||[];
      const ordered=forward?records:[...records].reverse();
      for (const r of ordered) {
        if (r.forward===forward) continue;
        const old=forward?r.raw:r.next, next=forward?r.next:r.raw;
        if (!changes.some(c=>c.before.includes(old)&&c.after.includes(next))) continue;
        await this.transaction(r.plans,forward,()=>{});
        r.forward=forward;
      }
    });
  }
}
module.exports={CanvasSync,collectChanges,changedLinks};
