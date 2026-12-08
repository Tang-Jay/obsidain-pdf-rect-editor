'use strict';
const {parseLink}=require('./core');

// PDF.js uses bottom-left page coordinates. Excalidraw's crop uses pixels in
// the already-rotated page bitmap. Compare in PDF units to the link precision.
function cropMatchesRect(image,rect) {
  const p=image.customData?.pdfPageViewProps, c=image.crop;
  if (!p||!c||!(c.naturalWidth>0&&c.naturalHeight>0)) return false;
  const w=p.right-p.left,h=p.top-p.bottom;
  if (!(w>0&&h>0)) return false;
  const rotation=((p.rotate??0)%360+360)%360;
  function point(x,y) {
    const u=x/c.naturalWidth,v=y/c.naturalHeight;
    switch(rotation){
      case 0:return [p.left+w*u,p.top-h*v];
      case 90:return [p.left+w*v,p.bottom+h*u];
      case 180:return [p.right-w*u,p.bottom+h*v];
      case 270:return [p.right-w*v,p.top-h*u];
      default:return [NaN,NaN];
    }
  }
  const a=point(c.x,c.y),b=point(c.x+c.width,c.y+c.height);
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]
    .every((v,i)=>Math.abs(v-rect[i])<=0.005001);
}

// Excalidraw regenerates PDF links from crops on each save, rounding to whole
// points. Keep the user's precise link only while it describes the actual crop.
function installLinkHook(app,data) {
  if (!data) return;
  const proto=Object.getPrototypeOf(data);
  const original=proto.syncCroppedPDFs;
  if (typeof original!=='function'||original.regionEditorHook) return;
  function sync(...args) {
    const keep=[];
    for (const e of this.scene?.elements||[]) {
      if (e.type!=='image'||e.isDeleted||!e.crop||!e.link) continue;
      let link;
      try{link=parseLink(e.link);}catch{continue;}
      if (!cropMatchesRect(e,link.rect)) continue;
      const asset=this.getFile(e.fileId);
      if (!asset?.file) continue;
      const source=asset.hostPath??this.file?.path??'';
      if(app.metadataCache.getFirstLinkpathDest(link.path,source)?.path!==asset.file.path)continue;
      const target=asset.linkParts?.original||'',hash=target.indexOf('#');
      if (hash<0||Number(new URLSearchParams(target.slice(hash+1)).get('page'))!==link.page)continue;
      keep.push([e,e.link]);
    }
    const result=original.apply(this,args);
    for (const [e,link] of keep) { e.link=link;this.elementLinks.set(e.id,link); }
    return result;
  }
  sync.regionEditorHook=true;
  proto.syncCroppedPDFs=sync;
  return ()=>{if(proto.syncCroppedPDFs===sync)proto.syncCroppedPDFs=original;};
}
module.exports={cropMatchesRect,installLinkHook};
