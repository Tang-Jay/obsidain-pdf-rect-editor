const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseLink}=require('../src/core');
const {drawingChanges,applyDrawing}=require('../src/drawing-sync');
const {installLinkHook,cropMatchesRect}=require('../src/drawing-links');
const {CanvasSync}=require('../src/canvas-sync');

const pdf={path:'papers/chapter.pdf',name:'chapter.pdf'};
const old=parseLink('[[chapter.pdf#page=3&rect=11.24,21.13,31.22,41.18&color=blue]]');
const rect=[12.12,22.15,37.23,44.88];
const props={left:0,right:100,bottom:0,top:100,rotate:0};
const image={id:'i',type:'image',x:7,y:9,width:40,height:60,frameId:'f',fileId:'page',angle:0,
  version:1,link:old.raw,customData:{pdfPageViewProps:props},crop:{
    x:11.24,y:58.82,width:19.98,height:20.05,naturalWidth:100,naturalHeight:100}};
const frame={id:'f',type:'frame',width:48,height:68,x:3,y:5,version:1};
const page={rotate:0,getViewport:()=>({width:100,height:100,convertToViewportRectangle:r=>[r[0],100-r[1],r[2],100-r[3]]})};
const plan=els=>drawingChanges(els,pdf,old,rect,page,p=>p===pdf.name?pdf:{path:p},id=>id==='page'?pdf.path:'other/file.pdf');

test('saving one Markdown region updates its Canvas card and Excalidraw crop, and undo restores all three', async () => {
  const note = {path: 'notes/source.md', extension: 'md'};
  const canvas = {path: 'maps/regions.canvas', extension: 'canvas'};
  const drawing = {path: 'maps/regions.excalidraw', extension: 'excalidraw'};
  const files = new Map([
    [note, old.raw],
    [canvas, JSON.stringify({nodes: [{id: 'card', type: 'text', text: '!' + old.raw}], edges: []})],
    [drawing, JSON.stringify({elements: [image, frame]})]
  ]);
  const vault = {
    getFiles: () => [...files.keys()],
    cachedRead: async file => files.get(file),
    process: async (file, edit) => files.set(file, edit(files.get(file)))
  };
  const ea = {
    isExcalidrawFile: file => file === drawing,
    getSceneFromFile: async file => JSON.parse(files.get(file)),
    getPathForImageFileId: () => pdf.path
  };
  const sync = new CanvasSync({
    vault,
    workspace: {getLeavesOfType: () => []},
    metadataCache: {getFirstLinkpathDest: path => path === pdf.name ? pdf : null},
    plugins: {plugins: {'obsidian-excalidraw-plugin': {ea}}}
  });
  const next = old.raw.replace(old.rect.join(','), rect.join(','));
  const save = link => vault.process(note, () => link);
  function checkReferences(link, expectedCrop) {
    assert.equal(files.get(note), link);
    assert.equal(JSON.parse(files.get(canvas)).nodes[0].text, '!' + link);
    const cropImage = JSON.parse(files.get(drawing)).elements[0];
    assert.equal(cropImage.link, link);
    for (const [key, value] of Object.entries(expectedCrop)) {
      assert.ok(Math.abs(cropImage.crop[key] - value) < 1e-8, key);
    }
  }

  const record = await sync.save(note, old.raw, next, () => save(next), page);
  checkReferences(next, {...image.crop, x: rect[0], y: image.crop.naturalHeight - rect[3],
    width: rect[2] - rect[0], height: rect[3] - rect[1]});
  await sync.undo(record, () => save(old.raw));
  checkReferences(old.raw, image.crop);
});

test('identify exact copies and native rounded links with a corroborating crop, leaving shared frames intact',()=>{
  const copy={...image,id:'copy',link:old.raw.replace(old.rect.join(','),old.rect.map(Math.round).join(',')),angle:0.4,width:80};
  const changes=plan([image,frame,copy,{...copy,id:'near',crop:{...copy.crop,x:11.31}},
    {...image,id:'asset',fileId:'wrong'},{...image,id:'page',link:old.raw.replace('page=3','page=4')},
    {...copy,id:'dir',link:old.raw.replace('chapter.pdf','other/chapter.pdf')},{...image,id:'deleted',isDeleted:true}]);
  assert.deepEqual(changes.map(c=>c.id),['i','copy']);
  assert.equal(changes[1].after.width,2*changes[0].after.width);
  assert.equal(changes[1].after.link,old.raw.replace(old.rect.join(','),rect.join(',')));
  assert.deepEqual(plan([image,frame]).map(c=>c.id),['i','f']);
});

test('crop registration uses the embedded page rotation and offset',()=>{
  const r=[20,35,50,55],p={left:10,right:110,bottom:5,top:205};
  for(const [angle,x,y,width,height] of [[0,10,150,30,20],[90,30,10,20,30],[180,60,30,30,20],[270,150,60,20,30]]){
    const side=angle===90||angle===270;
    const i={customData:{pdfPageViewProps:{...p,rotate:angle}},crop:{x,y,width,height,naturalWidth:side?200:100,naturalHeight:side?100:200}};
    assert.ok(cropMatchesRect(i,r));assert.equal(cropMatchesRect(i,[19.9,...r.slice(1)]),false);
  }
});

test('preserve precise links on ordinary drawing saves and allow recropping directly in Excalidraw',()=>{
  class Data {
    constructor(){this.scene={elements:[structuredClone(image)]};this.elementLinks=new Map();}
    getFile(){return {file:pdf,linkParts:{original:pdf.path+'#page=3'}};}
    syncCroppedPDFs(){const [e]=this.scene.elements;e.link='regenerated';this.elementLinks.set(e.id,e.link);}
  }
  const d=new Data(),method=Data.prototype.syncCroppedPDFs;
  const remove=installLinkHook({metadataCache:{getFirstLinkpathDest:()=>pdf}},d);
  d.syncCroppedPDFs();assert.equal(d.elementLinks.get('i'),old.raw);
  d.scene.elements[0].crop.x+=2;d.syncCroppedPDFs();assert.equal(d.elementLinks.get('i'),'regenerated');
  remove();assert.equal(Data.prototype.syncCroppedPDFs,method);
});

for(const format of ['json','compressed-json','legacy'])test('closed '+format+' save and undo preserve geometry, other elements and surrounding notes',async()=>{
  const ea={compressToBase64:s=>Buffer.from(s).toString('base64'),decompressFromBase64:s=>Buffer.from(s,'base64').toString()};
  const file={extension:format==='legacy'?'excalidraw':'md'},other={id:'text',type:'text',text:old.raw};
  const scene={elements:[image,frame,other],files:{keep:true}};
  const tick=String.fromCharCode(96).repeat(3),comment='备注 '+old.raw+'\n';
  const payload=format==='json'?JSON.stringify(scene):ea.compressToBase64(JSON.stringify(scene));
  let text=format==='legacy'?JSON.stringify(scene):comment+'## Element Links\ni: '+old.raw+'\n\n## Embedded Files\npage: [[chapter.pdf#page=3]]\n\n%%\n## Drawing\n'+tick+format+'\n'+payload+'\n'+tick+'\n%%';
  const app={workspace:{getLeavesOfType:()=>[]},plugins:{plugins:{'obsidian-excalidraw-plugin':{ea}}},vault:{process:async(f,cb)=>{text=cb(text);}}};
  const changes=plan(scene.elements);
  function read(){
    if(format==='legacy')return JSON.parse(text);
    const s=text.split(tick+format+'\n')[1].split('\n'+tick)[0];
    return JSON.parse(format==='json'?s:ea.decompressFromBase64(s));
  }
  for(const forward of [true,false]){
    await applyDrawing(app,{file,changes},forward);
    const s=read(),expected=forward?'after':'before';
    assert.deepEqual(s.elements[0].crop,changes[0][expected].crop);
    assert.equal(s.elements[0].x,7);assert.equal(s.elements[1].width,changes[1][expected].width);
    assert.deepEqual(s.elements[2],other);assert.deepEqual(s.files,{keep:true});
    if(format!=='legacy'){assert.ok(text.startsWith(comment));assert.ok(text.includes('i: '+changes[0][expected].link));}
  }
});
