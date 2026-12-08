const {test}=require('node:test');
const assert=require('node:assert/strict');
const {CanvasSync,collectChanges}=require('../src/canvas-sync');
const {parseLink}=require('../src/core');

const pdf={name:'sample.pdf',path:'papers/sample.pdf'};
const note={path:'notes/chapter.md'};
const canvas={path:'maps/chapter.canvas',extension:'canvas'};
const raw='[[sample.pdf#page=5&rect=1,2,3,4|定理]]';
const next=raw.replace('1,2,3,4','5,6,7,8');
const embed='![[papers/sample.pdf#color=blue&page=5&rect=1.0,2,3,4|650]]';
const updated=embed.replace('1.0,2,3,4','5,6,7,8');
const resolve=path=>[pdf.name,pdf.path].includes(path)?pdf:{path};
function model(){
  return {nodes:[
    {id:'a',type:'text',text:'定理 '+embed+' '+embed,x:1,y:2,width:740,height:150,color:'4'},
    {id:'b',type:'file',file:pdf.path,subpath:'#page=5&rect=1,2,3,4',x:3},
    {id:'c',type:'text',text:updated}
  ],edges:[{id:'e',fromNode:'a',toNode:'c'}],custom:{any:true}};
}
function fixture(open){
  let disk=JSON.stringify(model(),null,2), data=model();
  const view={file:canvas,canvas:{
    getData:()=>structuredClone(data), requestSave(){},
    nodes:new Map(data.nodes.map(n=>[n.id,{getData:()=>({...n}),setData:d=>Object.assign(n,d)}]))
  },save:async()=>{disk=JSON.stringify(data);}};
  const sync=new CanvasSync({metadataCache:{getFirstLinkpathDest:resolve},
    workspace:{getLeavesOfType:()=>open?[{view}]:[]},
    vault:{getFiles:()=>[canvas],cachedRead:async()=>disk,process:async(f,cb)=>{disk=cb(disk);}}});
  return {sync,read:()=>JSON.parse(disk),move:()=>{if(open)data.nodes[0].x=99;else{const d=JSON.parse(disk);d.nodes[0].x=99;disk=JSON.stringify(d);}}};
}
test('match the resolved PDF, page and old coordinates even if link parameters differ',()=>{
  const keep=[embed.replace('papers/','other/'),embed.replace('page=5','page=6'),
    embed.replace('1.0,2','0,2'),embed.replace('#color','#annotation=x&color')];
  const original=[...keep,embed.replace('|650','\\|650')].join('\n');
  const changes=collectChanges([{id:'selection',type:'text',text:original}],canvas,pdf,parseLink(raw),[5,6,7,8],resolve);
  assert.deepEqual(changes.map(c=>c.after),[[...keep,updated.replace('|650','\\|650')].join('\n')]);
});
for(const open of [false,true]){
  test((open?'open':'closed')+' Canvas save, undo and redo preserve layout and independently matching new regions',async()=>{
    const {sync,read,move}=fixture(open);
    const record=await sync.save(note,raw,next,()=>{});
    assert.equal(record.plans.length,1);
    assert.equal(read().nodes[0].text,'定理 '+updated+' '+updated);
    assert.equal(read().nodes[1].subpath,'#page=5&rect=5,6,7,8');
    move();
    await sync.undo(record,()=>{});
    const expected=model();expected.nodes[0].x=99;
    assert.deepEqual(read(),expected);
    await sync.editorHistory(note,[{before:[raw],after:[next]}],true);
    assert.equal(read().nodes[0].text,'定理 '+updated+' '+updated);
    await sync.editorHistory(note,[{before:[next],after:[raw]}],false);
    assert.deepEqual(read(),expected);
  });
  test((open?'open':'closed')+' Canvas rolls back when the source note changed before commit',async()=>{
    const {sync,read}=fixture(open);
    await assert.rejects(sync.save(note,raw,next,()=>{throw Error('stale');}),/stale/);
    assert.deepEqual(read(),model());
  });
}
