/* Read-only room-opening geometry; editor DOM setup is excluded. */
/* Wall sockets, ceiling tracks and skirting. Load after space-data and tiles. */
(function () {
  'use strict';
  const copy = value => JSON.parse(JSON.stringify(value));
  const number = value => Number(String(value).trim().replace(',', '.'));
  const round3 = value => Math.round(value * 1000) / 1000;
  const DEFAULT_SKIRTING = { enabled: true, heightCm: 10, depthCm: 1.5, color: '#f0eee8', wallIds: [], roomInteriors: false };

  function dataOf(plan) {
    const value = plan.installations || {};
    return { ...copy(value), sockets: copy(value.sockets || []), tracks: copy(value.tracks || []), skirting: { ...DEFAULT_SKIRTING, ...copy(value.skirting || {}), wallIds: copy(value.skirting?.wallIds || []) } };
  }
  function frameOf(plan, wallId) {
    const wall = plan.walls.find(w => w.id === wallId) || (globalThis.SOMASS_ROOMS?.roomWalls(plan)||[]).find(w=>w.id===wallId);
    if (!wall) throw Error('Prizin bağlı olduğu duvar bulunamadı.');
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
    if (length < .01) throw Error('Duvar uzunluğu geçersiz.');
    return { wall, length, ux: (wall.b.x - wall.a.x) / length, uy: (wall.b.y - wall.a.y) / length };
  }
  function socketPosition(plan, socket) {
    const f = frameOf(plan, socket.wallId);
    return { x: f.wall.a.x + f.ux * socket.offset, y: f.wall.a.y + f.uy * socket.offset };
  }
  function updateFixture(plan, kind, value, replaceId = null) {
    if (!['sockets', 'tracks'].includes(kind)) throw Error('Tesisat türü geçersiz.');
    const next = copy(plan); next.installations = dataOf(next);
    const items = next.installations[kind];
    if (replaceId === null) items.push(copy(value));
    else { const index = items.findIndex(item => item.id === replaceId); if (index < 0) throw Error('Bu öğe artık planda yok.'); items[index] = copy(value); }
    return next;
  }
  function removeFixture(plan, kind, id) {
    const next = copy(plan); next.installations = dataOf(next);
    next.installations[kind] = next.installations[kind].filter(item => item.id !== id);
    return next;
  }
  function resizedTrack(track, enteredLength) {
    const length = number(enteredLength), oldLength = Math.hypot(track.b.x - track.a.x, track.b.y - track.a.y);
    if (!Number.isFinite(length) || length < 1 || length > 100000 || oldLength < .01) throw Error('Ray uzunluğu 1 ile 100.000 cm arasında olmalı.');
    const next = copy(track);
    next.b = { x: round3(track.a.x + (track.b.x - track.a.x) * length / oldLength), y: round3(track.a.y + (track.b.y - track.a.y) * length / oldLength) };
    return next;
  }
  function spotsAlong(track) {
    const count = Math.max(0, Math.min(100, Math.floor(track.spotCount === undefined ? 4 : track.spotCount)));
    return Array.from({ length: count }, (_, i) => { const t = (i + .5) / count; return { x: track.a.x + (track.b.x - track.a.x) * t, y: track.a.y + (track.b.y - track.a.y) * t }; });
  }
  function applySkirtingScope(plan) {
    if (!plan || !Array.isArray(plan.walls) || plan.walls.length < 13) throw Error('4–13 arası mağaza duvarları bulunamadı.');
    const next = copy(plan); next.installations = dataOf(next);
    Object.assign(next.installations.skirting, { enabled: true, wallIds: plan.walls.slice(3, 13).map(wall => wall.id), roomInteriors: true });
    return next;
  }
  function skirtingSegments(plan, wallBodies = globalThis.SOMASS_WALL_BODY, spaceData = globalThis.SOMASS_SPACE_DATA, rooms = globalThis.SOMASS_ROOMS) {
    const skirting = dataOf(plan).skirting, result = [];
    if (!skirting.enabled) return result;
    // Retain old explicit main-wall semantics until room interiors are requested.
    if (!skirting.roomInteriors || !wallBodies?.wallBodies) {
      for (const wall of plan.walls || []) {
        if (wall.kind === 'passage' || skirting.wallIds.length && !skirting.wallIds.includes(wall.id)) continue;
        const frame = frameOf(plan,wall.id), section = wallBodies?.wallSection?.(plan,wall.id);
        const sign = section?.interiorSign || 1, offset = (section?.innerOffset || 0) + sign * skirting.depthCm / 2;
        const intervals = wallBodies?.solidWallIntervals?.(plan,wall.id) || spaceData?.solidIntervals?.(plan,wall.id,true) || [];
        for (const part of intervals) {
          const at = along => ({x:wall.a.x+frame.ux*along-frame.uy*offset,y:wall.a.y+frame.uy*along+frame.ux*offset});
          result.push({wallId:wall.id,a:at(part.start),b:at(part.end),depthCm:skirting.depthCm,heightCm:skirting.heightCm,color:skirting.color,normalOffset:offset,insideSign:sign,normal:{x:-frame.uy*sign,z:frame.ux*sign},start:part.start,end:part.end});
        }
      }
      return result;
    }
    const eps = 1e-7, cross = (a,b) => a.x*b.y-a.y*b.x;
    const minus = (a,b) => ({x:a.x-b.x,y:a.y-b.y});
    const area = points => points.reduce((sum,p,i) => sum+cross(p,points[(i+1)%points.length]),0)/2;
    const inside = (p,polygon) => {
      let yes=false;
      for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
        const a=polygon[j],b=polygon[i],ab=minus(b,a),ap=minus(p,a);
        if(Math.abs(cross(ab,ap))<eps && p.x>=Math.min(a.x,b.x)-eps && p.x<=Math.max(a.x,b.x)+eps && p.y>=Math.min(a.y,b.y)-eps && p.y<=Math.max(a.y,b.y)+eps) return true;
        if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) yes=!yes;
      }
      return yes;
    };
    // Clip the one-centimetre floor-side probe, retaining exact physical face endpoints.
    function clipped(a,b,polygon) {
      const r=minus(b,a),rr=r.x*r.x+r.y*r.y,cuts=[0,1];
      for(let i=0;i<polygon.length;i++) {
        const c=polygon[i],d=polygon[(i+1)%polygon.length],s=minus(d,c),ca=minus(c,a),den=cross(r,s);
        if(Math.abs(den)>eps) {
          const t=cross(ca,s)/den,u=cross(ca,r)/den;
          if(t>=-eps&&t<=1+eps&&u>=-eps&&u<=1+eps)cuts.push(Math.max(0,Math.min(1,t)));
        } else if(Math.abs(cross(ca,r))<eps && rr>eps) for(const p of [c,d]) {
          const t=((p.x-a.x)*r.x+(p.y-a.y)*r.y)/rr;
          if(t>=-eps&&t<=1+eps)cuts.push(Math.max(0,Math.min(1,t)));
        }
      }
      const sorted=cuts.sort((x,y)=>x-y).filter((x,i,list)=>!i||x-list[i-1]>eps),spans=[];
      for(let i=0;i<sorted.length-1;i++) {
        const lo=sorted[i],hi=sorted[i+1],t=(lo+hi)/2;
        if(hi-lo>eps&&inside({x:a.x+r.x*t,y:a.y+r.y*t},polygon))spans.push([lo,hi]);
      }
      return spans;
    }
    function union(spans) {
      const sorted=spans.filter(s=>s[1]-s[0]>eps).sort((a,b)=>a[0]-b[0]),out=[];
      for(const span of sorted) { const last=out[out.length-1]; if(last&&span[0]<=last[1]+eps)last[1]=Math.max(last[1],span[1]);else out.push([...span]); }
      return out;
    }
    function subtract(spans,cuts) {
      let out=spans;
      for(const [lo,hi] of cuts) out=out.flatMap(([a,b])=>hi<=a+eps||lo>=b-eps?[[a,b]]:[...(lo>a+eps?[[a,Math.min(b,lo)]]:[]),...(hi<b-eps?[[Math.max(a,hi),b]]:[])]);
      return out;
    }
    const bodies=wallBodies.wallBodies(plan), polygons=rooms?.roomPolygons?.(plan)||[], groups=new Map();
    for(const body of bodies) {
      const wall=body.wall,points=body.points;
      if(!wall||wall.kind==='passage'||!Array.isArray(points)||points.length!==4)continue;
      const section=body.section||wallBodies.wallSection?.(plan,body.wallId), frame=section||frameOf(plan,body.wallId);
      const sign=area(points)>=0?1:-1;
      const selectedMain=!wall.roomId&&(!skirting.wallIds.length||skirting.wallIds.includes(body.wallId));
      for(const edge of [0,2]) {
        const a=points[edge],b=points[edge+1],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);if(length<.01)continue;
        const normal={x:sign*dy/length,z:-sign*dx/length};
        const probeA={x:a.x+normal.x,y:a.y+normal.z},probeB={x:b.x+normal.x,y:b.y+normal.z};
        const mainFace=selectedMain&&normal.x*(-frame.uy)*(section?.interiorSign||1)+normal.z*frame.ux*(section?.interiorSign||1)>.9;
        let spans=mainFace?[[0,1]]:[];const roomHits=[];
        for(const room of polygons) for(const span of clipped(probeA,probeB,room.points)) { spans.push(span); roomHits.push({span,roomId:room.id}); }
        spans=union(spans);if(!spans.length)continue;
        const occluded=[];
        for(const other of bodies) if(other!==body&&Array.isArray(other.points)) occluded.push(...clipped(probeA,probeB,other.points));
        spans=subtract(spans,union(occluded));if(!spans.length)continue;
        let ux=dx/length,uy=dy/length;if(ux<-eps||(Math.abs(ux)<=eps&&uy<0)){ux=-ux;uy=-uy;}
        const quantum=1e6,key=[ux,uy,normal.x,normal.z,(a.x*normal.x+a.y*normal.z)].map(v=>Math.round(v*quantum)).join(':');
        if(!groups.has(key))groups.set(key,{ux,uy,normal,entries:[]});const group=groups.get(key);
        for(const [lo,hi] of spans) {
          const one={x:a.x+dx*lo,y:a.y+dy*lo},two={x:a.x+dx*hi,y:a.y+dy*hi};
          const t1=one.x*ux+one.y*uy,t2=two.x*ux+two.y*uy;
          const roomIds=roomHits.filter(hit=>Math.min(hi,hit.span[1])-Math.max(lo,hit.span[0])>eps).map(hit=>hit.roomId);
          group.entries.push({lo:Math.min(t1,t2),hi:Math.max(t1,t2),one,wallId:body.wallId,frame,roomIds,mainFace});
        }
      }
    }
    for(const group of groups.values()) {
      const merged=[];
      for(const entry of group.entries.sort((a,b)=>a.lo-b.lo||a.hi-b.hi)) {
        const last=merged[merged.length-1];
        if(last&&entry.lo<=last.hi+1e-5){last.hi=Math.max(last.hi,entry.hi);last.roomIds.push(...entry.roomIds);last.mainFace||=entry.mainFace;}
        else merged.push({...entry,roomIds:[...entry.roomIds]});
      }
      for(const entry of merged) {
        const {ux,uy,normal}=group,base=entry.one,baseT=base.x*ux+base.y*uy;
        const at=t=>({x:base.x+ux*(t-baseT)+normal.x*skirting.depthCm/2,y:base.y+uy*(t-baseT)+normal.z*skirting.depthCm/2});
        const a=at(entry.lo),b=at(entry.hi),frame=entry.frame,left={x:-frame.uy,y:frame.ux};
        const along=p=>(p.x-frame.wall.a.x)*frame.ux+(p.y-frame.wall.a.y)*frame.uy;
        const roomIds=[...new Set(entry.roomIds)];
        result.push({wallId:entry.wallId,a,b,depthCm:skirting.depthCm,heightCm:skirting.heightCm,color:skirting.color,normal,normalOffset:(a.x-frame.wall.a.x)*left.x+(a.y-frame.wall.a.y)*left.y,insideSign:normal.x*left.x+normal.z*left.y>=0?1:-1,start:Math.min(along(a),along(b)),end:Math.max(along(a),along(b)),...(roomIds.length?{roomId:roomIds[0],roomIds}:{}),scope:entry.mainFace?'shop-interior':'room-interior'});
      }
    }
    return result;
  }
  const exported = { dataOf, frameOf, socketPosition, updateFixture, removeFixture, resizedTrack, spotsAlong, skirtingSegments, applySkirtingScope };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  globalThis.SOMASS_INSTALLATIONS = exported;
})();
