/* Real Three.js room preview. Classic script, after installations.js. */
(function () {
  'use strict';
  const EPS = .005;
  function wallTopCm(plan,id,fallback){return globalThis.SOMASS_WALL_HEIGHT?.get?.(plan,id,fallback)??fallback;}
  function renderedWallBodies(plan,bodies,settings){const glazed=new Set((plan.openings||[]).filter(o=>o.type==='window').map(o=>o.wallId));return bodies.map(body=>({...body,heightCm:body.structuralColumnId?settings.ceilingHeightCm:wallTopCm(plan,body.wallId,glazed.has(body.wallId)?glazingBands(settings).whiteTop:settings.ceilingHeightCm)}));}
  // Full-height room cuts apply equally to wall bodies, glazing and attached parts.
  function cutWallSpans(plan,wallId,spans,suppliedWall) {
    let result=spans.map(span=>({...span}));
    for(const [start,end] of globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts?.(plan,wallId,suppliedWall)||[])result=result.flatMap(span=>end<=span.start+EPS||start>=span.end-EPS?[span]:[{...span,end:Math.min(span.end,start)},{...span,start:Math.max(span.start,end)}].filter(part=>part.end-part.start>EPS));
    return result;
  }
  function clipWallPolygon(plan,frame,points) {
    const cuts=globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts?.(plan,frame.wall.id,frame.wall)||[];
    if(!cuts.length)return[points.map(p=>({...p}))];
    const along=p=>(p.x-frame.wall.a.x)*frame.ux+(p.y-frame.wall.a.y)*frame.uy;
    const clip=(poly,test)=>{const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=test(a),db=test(b),ia=da>=-1e-7,ib=db>=-1e-7;if(ia)out.push(a);if(ia!==ib){const t=da/(da-db);out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}}return out;};
    let polygons=[points];
    for(const [start,end] of cuts)polygons=polygons.flatMap(poly=>[clip(poly,p=>start-along(p)),clip(poly,p=>along(p)-end)]).filter(poly=>poly.length>=3&&Math.abs(poly.reduce((n,p,i)=>n+p.x*poly[(i+1)%poly.length].y-p.y*poly[(i+1)%poly.length].x,0))>.0001);
    return polygons;
  }
  function doorPartPolygons(plan,frame,part) {
    const c=Math.cos(part.angle),s=Math.sin(part.angle),points=[[-part.width/2,-part.depth/2],[part.width/2,-part.depth/2],[part.width/2,part.depth/2],[-part.width/2,part.depth/2]].map(([x,z])=>({x:part.x+x*c-z*s,y:part.z+x*s+z*c}));
    return clipWallPolygon(plan,frame,points);
  }
  function planBounds(plan) {
    const points = (plan.walls || []).flatMap(w => [w.a, w.b]);
    for (const polygon of globalThis.SOMASS_ROOMS?.roomPolygons?.(plan) || []) points.push(...polygon.points);
    for (const polygon of globalThis.SOMASS_ROOMS?.structuralColumnPolygons?.(plan) || []) points.push(...polygon.points);
    for (const body of globalThis.SOMASS_WALL_BODY?.wallBodies?.(plan) || []) points.push(...body.points);
    if (!points.length) return null;
    return { minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)), minY: Math.min(...points.map(p => p.y)), maxY: Math.max(...points.map(p => p.y)) };
  }
  function tileUV(point, settings) {
    const s = settings || {}, origin = s.origin || { x: 0, y: 0 };
    const px = (s.widthCm || 80) + (s.groutMm === undefined ? 2 : s.groutMm) / 10;
    const py = (s.heightCm || 80) + (s.groutMm === undefined ? 2 : s.groutMm) / 10;
    return { u: (point.x - origin.x) / px, v: -(point.y - origin.y) / py };
  }
  function floorTileSettings(plan, helpers = globalThis.SOMASS_TILE_FLOOR) {
    return helpers?.effectiveTileSettings ? helpers.effectiveTileSettings(plan) : plan.floorTiles || { enabled: true, widthCm: 80, heightCm: 80, groutMm: 2, origin: { x: 0, y: 0 } };
  }
  function wallGeometryPlan(plan, helpers = globalThis.SOMASS_CORNER_DETAILS, rooms = globalThis.SOMASS_ROOMS) {
    const base = helpers?.effectiveWalls ? helpers.effectiveWalls(plan) : plan.walls;
    const roomWalls = rooms?.roomWalls?.(plan) || [];
    return base === plan.walls && !roomWalls.length ? plan : { ...plan, walls: [...base, ...roomWalls] };
  }
  function wallPlacement(plan, wallId, geometryWalls, helpers = globalThis.SOMASS_WALL_BODY) {
    const depth = plan.spaceSettings?.wallThicknessCm || 12;
    const section = helpers?.wallSection?.(plan, wallId, geometryWalls);
    return section ? { ...section, depth: section.depth || section.thicknessCm || depth, outward: section.mode ? section.mode === 'outward' : Math.abs(section.minOffset * section.maxOffset) < EPS } : { depth, centerOffset: 0, minOffset: -depth / 2, maxOffset: depth / 2, outwardSign: 0, outward: false };
  }
  function auxiliaryFloorPolygons(plan, helpers = globalThis.SOMASS_ROOMS) {
    return (helpers?.roomPolygons?.(plan) || []).filter(polygon => Array.isArray(polygon.points) && polygon.points.length >= 3);
  }
  function chamferPolygon(points, requestedCm) {
    const amount = Number.isFinite(requestedCm) ? Math.max(0, requestedCm) : 0;
    if (!amount || !points?.length) return (points || []).map(point => ({ ...point }));
    return points.flatMap((point, i) => {
      const previous = points[(i + points.length - 1) % points.length], next = points[(i + 1) % points.length];
      const before = Math.hypot(previous.x - point.x, previous.y - point.y), after = Math.hypot(next.x - point.x, next.y - point.y);
      const trim = Math.min(amount, before / 3, after / 3);
      return [{ x: point.x + (previous.x - point.x) * trim / before, y: point.y + (previous.y - point.y) * trim / before }, { x: point.x + (next.x - point.x) * trim / after, y: point.y + (next.y - point.y) * trim / after }];
    });
  }
  function columnFootprint(object) {
    if(object.constructionType === 'wall-clad-column' && globalThis.SOMASS_WALL_CLAD?.footprint) return globalThis.SOMASS_WALL_CLAD.footprint(object);
    const angle = object.rotation * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const points = [[-object.w / 2, -object.h / 2], [object.w / 2, -object.h / 2], [object.w / 2, object.h / 2], [-object.w / 2, object.h / 2]].map(([x, y]) => ({ x: object.x + x * c - y * s, y: object.y + x * s + y * c }));
    return chamferPolygon(points, object.columnAppearance?.chamferCm);
  }
  function beamGeometry(plan, helpers = globalThis.SOMASS_BEAMS) {
    const beams = helpers?.resolveBeams?.(plan) || [];
    return beams.map(beam => {
      if (![beam.a?.x, beam.a?.y, beam.b?.x, beam.b?.y, beam.widthCm, beam.bottomCm].every(Number.isFinite) || beam.widthCm <= 0 || beam.bottomCm < 0) throw Error('Kirişin konumunu ve alt kotunu kontrol et.');
      const dx = beam.b.x - beam.a.x, dy = beam.b.y - beam.a.y, length = Math.hypot(dx, dy);
      if (length < EPS) throw Error('Kirişin iki ucu birbirinden farklı olmalı.');
      const nx = -dy / length * beam.widthCm / 2, ny = dx / length * beam.widthCm / 2;
      const corners = [{ x: beam.a.x + nx, y: beam.a.y + ny }, { x: beam.b.x + nx, y: beam.b.y + ny }, { x: beam.b.x - nx, y: beam.b.y - ny }, { x: beam.a.x - nx, y: beam.a.y - ny }];
      const heightKnown = Number.isFinite(beam.heightCm) && beam.heightCm > 0;
      return { ...beam, a: { ...beam.a }, b: { ...beam.b }, length, angle: Math.atan2(dy, dx), center: { x: (beam.a.x + beam.b.x) / 2, y: (beam.a.y + beam.b.y) / 2 }, corners, heightKnown, topCm: heightKnown ? beam.bottomCm + beam.heightCm : null, representation: heightKnown ? 'solid' : 'underside-only' };
    });
  }
  function orbitPosition(target, radius, azimuth, polar) {
    return { x: target.x + radius * Math.sin(polar) * Math.sin(azimuth), y: target.y + radius * Math.cos(polar), z: target.z + radius * Math.sin(polar) * Math.cos(azimuth) };
  }
  function doorwayLintels(plan, wallId, ceilingHeightCm, doorHeightCm) {
    ceilingHeightCm=wallTopCm(plan,wallId,ceilingHeightCm);
    const spans=(plan.openings || []).filter(o => o.wallId === wallId && o.type === 'door').map(o => { const height = (o.doorSystem === 'glazing-module' || o.heightMode === 'glazing') ? Math.min(ceilingHeightCm,plan.spaceSettings?.glazingHeightCm || 262) : doorHeightCm; return { start: o.offset, end: o.offset + o.width, bottom: height, top: ceilingHeightCm }; }).filter(span=>span.top>span.bottom);
    return cutWallSpans(plan,wallId,spans,(plan.walls||[]).find(w=>w.id===wallId));
  }
  function glazingPostSpans(openings,length,postWidth=1.8) {
    const offsets=(openings||[]).filter(o=>o.type==='window').flatMap(o=>[o.offset,o.offset+o.width]).filter(Number.isFinite).sort((a,b)=>a-b);
    const spans=[];
    for(const offset of offsets){const start=Math.max(0,Math.min(Math.max(0,length-postWidth),offset)),end=Math.min(length,start+postWidth);if(end-start>EPS&&!spans.some(span=>Math.abs(span.start-start)<EPS))spans.push({start,end});}
    return spans;
  }
  function glazingBands(settings) {
    const glassTop = settings.glazingHeightCm === undefined ? 262 : settings.glazingHeightCm;
    const whiteTop = glassTop + (settings.glazingTopBandCm === undefined ? 70 : settings.glazingTopBandCm);
    const blackHeightKnown = Number.isFinite(settings.upperBlackHeightCm), blackHeightMeasured = blackHeightKnown && settings.upperBlackHeightConfirmed === true;
    return { glassTop, whiteTop, blackTop: blackHeightKnown ? whiteTop + settings.upperBlackHeightCm : Math.max(whiteTop, settings.ceilingHeightCm), blackHeightMeasured, blackHeightKnown, blackHeightDerived: !blackHeightMeasured && blackHeightKnown && settings.ceilingHeightConfirmed === true && Math.abs(whiteTop + settings.upperBlackHeightCm - settings.ceilingHeightCm) < .01 };
  }
  function shopBandPanels(plan, geometryPlan = wallGeometryPlan(plan)) {
    const settings = globalThis.SOMASS_SPACE_DATA?.getSettings?.(plan) || plan.spaceSettings || {};
    if (settings.upperBlackBandScope !== 'shop-interior') return [];
    const bands = glazingBands(settings), bottom = bands.whiteTop;
    const baseTop = Math.min(bands.blackTop, settings.ceilingHeightCm || 472);
    if (baseTop <= bottom) return [];
    const panels = [];
    for (const wall of geometryPlan.walls || []) {
      if (wall.roomId || wall.kind === 'passage') continue;
      const top=wallTopCm(plan,wall.id,baseTop);if(top<=bottom)continue;
      const openings = (geometryPlan.openings || []).filter(o => o.wallId === wall.id);
      // Glazed walls already have the full upper band in the existing model.
      if (openings.some(o => o.type === 'window')) continue;
      const length = Math.hypot(wall.b.x-wall.a.x,wall.b.y-wall.a.y);
      if (length < EPS) continue;
      const section = wallPlacement(plan,wall.id,geometryPlan.walls);
      const insideSign = section.outwardSign ? -section.outwardSign : 1;
      const face = section.outward ? 0 : insideSign * section.depth / 2;
      const levels = [...new Set([bottom,top,...openings.map(o=>Math.min(top,Math.max(bottom,o.type==='door'?(settings.doorHeightCm||210):bands.glassTop)))])].sort((a,b)=>a-b);
      for (let i=0;i<levels.length-1;i++) {
        const lower=levels[i],upper=levels[i+1],middle=(lower+upper)/2;
        let spans=cutWallSpans(plan,wall.id,[{start:0,end:length}],wall);
        for (const o of openings) {
          const openingTop=o.type==='door'?(settings.doorHeightCm||210):bands.glassTop;
          if(openingTop<=middle)continue;
          const result=[];for(const span of spans){const a=Math.max(0,o.offset),b=Math.min(length,o.offset+o.width);if(b<=span.start||a>=span.end)result.push(span);else{if(a>span.start)result.push({start:span.start,end:a});if(b<span.end)result.push({start:b,end:span.end});}}spans=result;
        }
        for(const span of spans)if(span.end-span.start>EPS)panels.push({wallId:wall.id,start:span.start,end:span.end,bottom:lower,top:upper,normalOffset:face+insideSign*.25,insideSign,depth:0});
      }
    }
    return panels;
  }
  function ceilingSurfaces(plan, mainPoints, helpers = globalThis.SOMASS_ROOMS) {
    const settings = globalThis.SOMASS_SPACE_DATA?.getSettings?.(plan) || plan.spaceSettings || {};
    if (!settings.ceilingEnabled || settings.ceilingVisible === false) return [];
    const surfaces = [];
    if (mainPoints?.length >= 3) surfaces.push({ id: 'ceiling-shop', points: mainPoints });
    if (settings.ceilingScope !== 'shop') for (const polygon of auxiliaryFloorPolygons(plan, helpers)) surfaces.push({ id: 'ceiling-' + (polygon.id || polygon.roomId || surfaces.length), points: polygon.points });
    return surfaces.map(surface => ({ ...surface, points: surface.points.map(p => ({ x: p.x, y: p.y })), heightCm: settings.ceilingHeightCm || 472, color: settings.ceilingColor==='#171b16'?'#191919':settings.ceilingColor || '#191919' }));
  }
  function ceilingViewOrbit(points, heightCm) {
    if (!points?.length) return null;
    let twiceArea = 0, cx = 0, cy = 0;
    for (let i=0;i<points.length;i++) { const a=points[i],b=points[(i+1)%points.length],cross=a.x*b.y-b.x*a.y; twiceArea+=cross;cx+=(a.x+b.x)*cross;cy+=(a.y+b.y)*cross; }
    if (Math.abs(twiceArea)>EPS) { cx/=3*twiceArea;cy/=3*twiceArea; }
    else { cx=points.reduce((sum,p)=>sum+p.x,0)/points.length;cy=points.reduce((sum,p)=>sum+p.y,0)/points.length; }
    const horizontal = 800, eyeHeight = Math.min(160, heightCm-30), vertical = eyeHeight-heightCm, radius = Math.hypot(horizontal,vertical);
    return { target: { x: cx, y: heightCm, z: cy }, radius, azimuth: 3, polar: Math.acos(vertical/radius) };
  }
  function entranceInspectionOrbit(plan) {
    const door=(plan.openings||[]).find(o=>o.id==='giris-kapisi'),wall=door&&(plan.walls||[]).find(w=>w.id===door.wallId);if(!wall)return null;
    const length=Math.hypot(wall.b.x-wall.a.x,wall.b.y-wall.a.y),ux=(wall.b.x-wall.a.x)/length,uy=(wall.b.y-wall.a.y)/length,mid=door.offset+door.width/2;
    const target={x:wall.a.x+ux*mid,y:(plan.spaceSettings?.glazingHeightCm||262)/2,z:wall.a.y+uy*mid};
    const distance=door.doorSystem==='open-passage'?Math.max(900,length*1.45):520;
    const dx=door.doorSystem==='open-passage'?uy*distance:ux*250-uy*520,dz=door.doorSystem==='open-passage'?-ux*distance:uy*250+ux*520,dy=door.doorSystem==='open-passage'?220:160,radius=Math.hypot(dx,dy,dz);
    return{target,radius,azimuth:Math.atan2(dx,dz),polar:Math.acos(dy/radius)};
  }
  function doorInspectionOrbit(plan) {
    const doors=(plan.openings||[]).filter(o=>o.type==='door'&&o.wallId==='739709dc-f0b6-405b-a5cb-c1424d9a34b5');
    if(!doors.length)return null;
    const centers=doors.map(o=>{const w=plan.walls.find(w=>w.id===o.wallId),length=Math.hypot(w.b.x-w.a.x,w.b.y-w.a.y),t=(o.offset+o.width/2)/length;return{x:w.a.x+(w.b.x-w.a.x)*t,z:w.a.y+(w.b.y-w.a.y)*t};});
    return{target:{x:centers.reduce((n,p)=>n+p.x,0)/centers.length,y:(plan.spaceSettings?.doorHeightCm||210)*.48,z:centers.reduce((n,p)=>n+p.z,0)/centers.length},radius:620,azimuth:2.35,polar:1};
  }
  function beamInspectionOrbit(plan) {
    const beam=beamGeometry(plan).find(b=>b.id==='beam-column2-opposite-step');if(!beam)return null;
    return{target:{x:beam.center.x,y:beam.bottomCm+(beam.heightKnown?beam.heightCm*.35:0),z:beam.center.y},radius:Math.max(800,beam.length*1.4),azimuth:3.12,polar:1.05};
  }
  function kitchenJunctionOrbit(plan) {
    const wall=(plan.walls||[]).find(w=>w.id==='kitchen-entry-extension');if(!wall)return null;
    const target={x:wall.b.x,y:(plan.spaceSettings?.ceilingHeightCm||462.8)/2,z:wall.b.y},dx=450,dz=-400,dy=250,radius=Math.hypot(dx,dy,dz);
    return {target,radius,azimuth:Math.atan2(dx,dz),polar:Math.acos(dy/radius)};
  }
  function roomBandInspectionOrbit(plan) {
    const polygons=globalThis.SOMASS_ROOMS?.roomPolygons?.(plan)||[],room=polygons.find(room=>room.code==='O01')||polygons[0];if(!room)return null;
    const xs=room.points.map(p=>p.x),zs=room.points.map(p=>p.y),span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs));
    return {target:{x:(Math.min(...xs)+Math.max(...xs))/2,y:(plan.spaceSettings?.ceilingHeightCm||462.8)*.52,z:(Math.min(...zs)+Math.max(...zs))/2},radius:Math.max(850,span*1.7),azimuth:2.25,polar:.72};
  }
  function cabinetWallRecesses(plan) {
    return (plan.safetyFixtures||[]).filter(fixture=>fixture.kind==='fire-cabinet').map(fixture=>globalThis.SOMASS_FIRE_CABINET?.resolveFixture(plan,fixture)).filter(g=>g?.mounting==='recessed'&&g.depthCm>g.projectionCm).map(g=>({wallId:g.wall.id,wall:g.wall,startCm:g.startCm,endCm:g.endCm,bottomCm:g.bottomCm,topCm:g.bottomCm+g.heightCm,minOffsetCm:Math.min(g.backOffsetCm,g.frontOffsetCm),maxOffsetCm:Math.max(g.backOffsetCm,g.frontOffsetCm),mounting:g.mounting,depthCm:g.depthCm,projectionCm:g.projectionCm}));
  }
  function cabinetMeshGeometry(T,p) {
    const width=p.endCm-p.startCm,height=p.topCm-p.bottomCm;
    if(p.shape==='ring')return new T.TorusGeometry(p.radiusCm-p.tubeCm,p.tubeCm,12,72);
    if(p.shape==='disc'){const geometry=new T.CylinderGeometry(p.radiusCm,p.radiusCm,p.depthCm,48);geometry.rotateX(Math.PI/2);return geometry;}
    if(p.shape==='cylinder')return new T.CylinderGeometry(p.radiusTopCm??p.radiusCm,p.radiusBottomCm??p.radiusCm,height,32);
    if(p.shape==='sphere')return new T.SphereGeometry(p.radiusCm,32,20);
    if(p.shape==='tube'){
      const cx=(p.startCm+p.endCm)/2,cy=(p.bottomCm+p.topCm)/2,points=p.path.map(point=>new T.Vector3(point.alongCm-cx,point.yCm-cy,point.normalOffsetCm-p.normalOffsetCm));
      const curve=points.length===2?new T.LineCurve3(points[0],points[1]):new T.CatmullRomCurve3(points,false,'centripetal');
      return new T.TubeGeometry(curve,Math.max(12,Math.min(720,(points.length-1)*3)),p.tubeCm,10,false);
    }
    return new T.BoxGeometry(width,height,p.depthCm);
  }
  function clipPrismJoinCaps(geometry,edges,T=globalThis.THREE,faceCuts=[]) {
    if(!edges?.length&&!faceCuts.length)return geometry;
    const source=geometry.index?geometry.toNonIndexed():geometry,position=source.getAttribute('position'),normal=source.getAttribute('normal'),uv=source.getAttribute('uv');
    const positions=[],normals=[],uvs=[],tolerance=.003;
    const onEdge=(i,edge)=>{const dx=edge.b.x-edge.a.x,dz=edge.b.y-edge.a.y,length=Math.hypot(dx,dz),x=position.getX(i)-edge.a.x,z=position.getZ(i)-edge.a.y;if(length<.000001)return false;const along=(x*dx+z*dz)/length,away=Math.abs(x*dz-z*dx)/length;return along>=-tolerance&&along<=length+tolerance&&away<=tolerance;};
    const vertex=i=>[position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i),...(uv?[uv.getX(i),uv.getY(i)]:[])];
    const fraction=(v,edge)=>{const dx=edge.b.x-edge.a.x,dz=edge.b.y-edge.a.y;return ((v[0]-edge.a.x)*dx+(v[2]-edge.a.y)*dz)/(dx*dx+dz*dz);};
    const clip=(polygon,edge,boundary,below)=>{
      const result=[];
      for(let k=0;k<polygon.length;k++){
        const a=polygon[k],b=polygon[(k+1)%polygon.length],fa=fraction(a,edge)-boundary,fb=fraction(b,edge)-boundary,insideA=below?fa<=0:fa>=0,insideB=below?fb<=0:fb>=0;
        if(insideA)result.push(a);
        if(insideA!==insideB){const t=fa/(fa-fb);result.push(a.map((value,j)=>value+(b[j]-value)*t));}
      }
      return result;
    };
    const emit=v=>{positions.push(...v.slice(0,3));normals.push(...v.slice(3,6));if(uv)uvs.push(...v.slice(6,8));};
    for(let i=0;i<position.count;i+=3){
      const horizontal=Math.abs(normal.getY(i))>.5;
      if(!horizontal&&edges?.some(edge=>[i,i+1,i+2].every(index=>onEdge(index,edge))))continue;
      let polygons=[[vertex(i),vertex(i+1),vertex(i+2)]];
      if(!horizontal)for(const cut of faceCuts.filter(edge=>[i,i+1,i+2].every(index=>onEdge(index,edge)))){
        polygons=polygons.flatMap(polygon=>[...(cut.start>0?[clip(polygon,cut,cut.start,true)]:[]),...(cut.end<1?[clip(polygon,cut,cut.end,false)]:[])]).filter(polygon=>polygon.length>=3);
      }
      for(const polygon of polygons)for(let j=1;j+1<polygon.length;j++){
        const a=polygon[0],b=polygon[j],c=polygon[j+1],ab=b.slice(0,3).map((v,k)=>v-a[k]),ac=c.slice(0,3).map((v,k)=>v-a[k]);
        if(Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])>1e-10){emit(a);emit(b);emit(c);}
      }
    }
    const result=new T.BufferGeometry();result.setAttribute('position',new T.Float32BufferAttribute(positions,3));result.setAttribute('normal',new T.Float32BufferAttribute(normals,3));if(uv)result.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    if(source!==geometry)source.dispose();return result;
  }
  function createRoomRenderer(T, document, lowMemory = false) {
    const attempts = lowMemory ? [false] : [true, false], reasons = [];
    for (const antialias of attempts) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
      let creationReason = '', candidate;
      const onCreationError = event => { creationReason = event.statusMessage || ''; };
      canvas.addEventListener('webglcontextcreationerror', onCreationError);
      try {
        candidate = new T.WebGLRenderer({ canvas, antialias, alpha: false, powerPreference: 'default' });
        if (candidate.getContext?.().isContextLost?.()) throw Error('WebGL bağlantısı başlangıçta kesildi.');
        return { renderer: candidate, lowMemory: lowMemory || !antialias };
      } catch (error) {
        reasons.push(creationReason || error?.message || String(error));
        try { candidate?.dispose(); candidate?.forceContextLoss(); } catch (_) {}
        canvas.remove();
      } finally { canvas.removeEventListener('webglcontextcreationerror', onCreationError); }
    }
    const error = Error('WebGL başlatılamadı: ' + [...new Set(reasons)].join(' / '));
    error.code = 'SOMASS_WEBGL_START'; throw error;
  }
  const pure = { wallTopCm, renderedWallBodies, planBounds, tileUV, floorTileSettings, wallGeometryPlan, wallPlacement, auxiliaryFloorPolygons, columnFootprint, chamferPolygon, beamGeometry, orbitPosition, doorwayLintels, glazingBands, glazingPostSpans, shopBandPanels, ceilingSurfaces, ceilingViewOrbit, doorInspectionOrbit, entranceInspectionOrbit, beamInspectionOrbit, kitchenJunctionOrbit, roomBandInspectionOrbit, cabinetWallRecesses, cabinetMeshGeometry, clipPrismJoinCaps, createRoomRenderer, cutWallSpans, clipWallPolygon, doorPartPolygons };
  if (typeof module !== 'undefined' && module.exports) module.exports = pure;
  if (!globalThis.document) return;

  let active = false, initialized = false, failed = false, fullscreen = false, contextSuspended = false, lowMemoryMode = false;
  let renderer, scene, camera3d, room, sunlight, tileTexture;
  let lastSignature = '', framePending = false, fitted = false, interiorView = false;
  let viewWidth = 1, viewHeight = 1;
  let orbit = { target: { x: 0, y: 90, z: 0 }, radius: 2200, azimuth: 2.35, polar: .93 };
  const materials = {}, pointers3d = new Map();
  let drag3d = null, pinch3d = null, extraMaterials = [];
  const partitionGroups = new Map();

  const switcher = document.createElement('div');
  switcher.className = 'space-view-switch'; switcher.setAttribute('role', 'group'); switcher.setAttribute('aria-label', 'Plan görünümü');
  switcher.innerHTML = '<button type="button" id="space2dButton" class="is-active" aria-pressed="true">2D Plan</button><button type="button" id="space3dButton" aria-pressed="false">3D Mekân</button>';
  const drawingTop = document.querySelector('.drawing-top');
  drawingTop.insertBefore(switcher, drawingTop.lastElementChild);
  const host = document.createElement('div'); host.id = 'space3dHost'; host.className = 'space-3d-host'; host.hidden = true;
  host.innerHTML = '<div id="space3dViewport" class="space-3d-viewport" role="region" aria-label="Etkileşimli üç boyutlu mağaza"></div><div class="space-3d-topbar"><div class="space-3d-camera-tools" role="group" aria-label="3D kamera"><button type="button" id="space3dAxon">Perspektif</button><button type="button" id="space3dTop">Üstten</button><button type="button" id="space3dDoorView">Kapıları incele</button><button type="button" id="space3dEntranceView">Girişe bak</button><button type="button" id="space3dCeilingView">Tavana bak</button><button type="button" id="space3dCeilingToggle" aria-pressed="true">Tavanı gizle</button><button type="button" id="space3dFit">Sığdır</button><button type="button" id="space3dExpand" aria-label="3D görünümünü büyüt">⤢</button></div><form id="space3dHeightForm" class="space-3d-height"><label for="space3dCeiling">Tavan <input id="space3dCeiling" inputmode="decimal" value="472" aria-label="Tavan yüksekliği, santimetre"><span>cm</span></label><button type="submit" title="Tavan ölçüsünü teyit et" aria-label="Tavan ölçüsünü teyit et">✓</button><small id="space3dHeightStatus">Geçici yükseklik</small></form></div><div class="space-3d-bottom"><div class="space-3d-help"><strong>Gerçek 3D önizleme</strong><span>Sürükle: döndür · Shift / sağ tuş: kaydır · Tekerlek: yaklaş</span></div><span id="space3dCounts"></span></div><div id="space3dBoundaryNote" class="space-3d-boundary"></div><div id="space3dError" class="space-3d-error" hidden><strong>3D görünümü açılamadı</strong><p id="space3dErrorText"></p><button type="button" id="space3dBack">2D plana dön</button></div>';
  $('canvasWrap').append(host);
  const viewport = $('space3dViewport');
  const retry3dButton = document.createElement('button'); retry3dButton.id = 'space3dRetry'; retry3dButton.type = 'button'; retry3dButton.textContent = '3B görünümünü yeniden aç'; $('space3dBack').before(retry3dButton);
  const data = () => globalThis.SOMASS_SPACE_DATA;
  const readSettings = () => data() ? data().getSettings(model) : { ceilingHeightCm: 472, ceilingHeightConfirmed: false, wallThicknessCm: 12, doorHeightCm: 210 };
  const readInstallations = () => data() ? data().getInstallations(model) : { sockets: [], tracks: [], skirting: { enabled: true, heightCm: 10, depthCm: 1.5, color: '#f0eee8', wallIds: [] } };
  function updateHeader() {
    const s = readSettings(), installations = readInstallations();
    if (document.activeElement !== $('space3dCeiling')) $('space3dCeiling').value = s.ceilingHeightCm;
    $('space3dHeightStatus').textContent = s.ceilingHeightConfirmed ? 'Teyitli yükseklik' : 'Geçici · ölçülmedi';
    $('space3dHeightForm').classList.toggle('is-temporary', !s.ceilingHeightConfirmed);
    $('space3dCounts').textContent = `${installations.sockets.length} priz · ${installations.tracks.length} spot rayı`;
    $('space3dCeilingView').disabled = !s.ceilingEnabled || s.ceilingVisible === false;
    $('space3dCeilingToggle').disabled = !s.ceilingEnabled;
    $('space3dCeilingToggle').textContent = s.ceilingVisible === false ? 'Tavanı göster' : 'Tavanı gizle';
    $('space3dCeilingToggle').setAttribute('aria-pressed',String(s.ceilingEnabled && s.ceilingVisible !== false));
    const bands = glazingBands(s);
    const floorNote = polygonInfo() ? '' : 'Plan açık; zemin sınır kutusu önizlemesidir. ';
    $('space3dBoundaryNote').textContent = `${s.ceilingEnabled ? (s.ceilingVisible === false ? 'Siyah tavan gizli. ' : 'Tavanın tamamı siyah. ') : ''}${floorNote}Cam ${fmt(bands.glassTop)} cm + beyaz bant ${fmt(bands.whiteTop - bands.glassTop)} cm. ${bands.blackHeightMeasured ? `Üst siyah alan ${fmt(bands.blackTop-bands.whiteTop)} cm, teyitli.` : bands.blackHeightDerived ? `Üst siyah bölüm ${fmt(bands.blackTop-bands.whiteTop)} cm; net tavan yüksekliğinden hesaplandı.` : bands.blackHeightKnown ? `Üst siyah alan yaklaşık ${fmt(bands.blackTop-bands.whiteTop)} cm; toplam yükseklik tahmini.` : 'Üst siyah alanın yüksekliği ölçülmedi; 3D’de geçici tavan çizgisine kadar gösterilir.'} Kapı yüksekliği ve duvar kalınlığı önizleme ayarıdır.`;
  }
  const errorDetails = document.createElement('details'), errorSummary = document.createElement('summary'), errorReason = document.createElement('p');
  errorSummary.textContent = 'Hata ayrıntısı'; errorDetails.append(errorSummary, errorReason); $('space3dError').append(errorDetails);
  function show3dError(reason, message) {
    $('space3dError').hidden = false; $('space3dError').dataset.reason = reason;
    $('space3dErrorText').textContent = message; errorReason.textContent = reason;
  }
  function fail(error) {
    failed = true; contextSuspended = false;
    const reason = error?.message || String(error || 'Bilinmeyen görüntüleme hatası');
    console.error('SOMASS 3B görünüm:', reason);
    show3dError(reason, /webgl|context|gpu/i.test(reason) ? 'Tarayıcı 3B görüntüyü başlatamadı. Hafif modda yeniden dene. Yine açılmazsa Projeyi kaydet ile JSON yedeği al; yedeği Chrome veya Safari’de Plan aç ile açabilirsin.' : '3B çizilirken bir hata oluştu: ' + reason);
    release3d();
  }
  function contextLost(event) {
    event.preventDefault(); if (event.target !== renderer?.domElement) return;
    failed = true; contextSuspended = true; lowMemoryMode = true;
    clearTimeout(qualityTimer); framePending = false; pointers3d.clear(); drag3d = pinch3d = null;
    globalThis.SOMASS_3D_EDIT?.disconnect?.();
    show3dError('WebGL görüntüleme bağlantısı kesildi.', 'Tarayıcının 3B bağlantısı kesildi; geri gelmesi bekleniyor. Beklemek yerine hafif modda yeniden açabilirsin.');
  }
  function contextRestored(event) {
    if (!contextSuspended || event.target !== renderer?.domElement) return;
    contextSuspended = failed = false; $('space3dError').hidden = true;
    quality = 'flow'; qualitySelect.value = quality;
    globalThis.SOMASS_3D_EDIT?.connect({ canvas: renderer.domElement, scene, camera: camera3d, requestDraw, getPartitionGroup: id => partitionGroups.get(id) });
    setInteractionQuality(false); resize3d(); requestDraw();
  }
  function release3d() {
    clearTimeout(qualityTimer); contextSuspended = false;
    try { globalThis.SOMASS_3D_EDIT?.disconnect?.(); } catch (error) { console.warn('SOMASS 3B düzenleme temizliği:', error.message); }
    disposeRoom();
    for (const key of Object.keys(materials)) { try { materials[key]?.dispose?.(); } catch (_) {} delete materials[key]; }
    if (renderer) {
      const canvas = renderer.domElement; canvas.removeEventListener('webglcontextlost', contextLost); canvas.removeEventListener('webglcontextrestored', contextRestored);
      try { renderer.dispose(); } catch (_) {} try { renderer.forceContextLoss(); } catch (_) {}
      canvas.remove(); renderer = null;
    }
    scene = null; camera3d = null; sunlight = null; initialized = false; framePending = false; lastSignature = '';
    pointers3d.clear(); drag3d = null; pinch3d = null;
  }
  function retry3d() {
    lowMemoryMode = true; quality = 'flow'; qualitySelect.value = quality;
    release3d(); failed = false; $('space3dError').hidden = true;
    setView('3d');
  }
  retry3dButton.onclick = retry3d;
  retry3dButton.textContent = '3B’yi hafif modda yeniden aç';
  function initialize() {
    if (initialized || failed) return;
    if (!globalThis.THREE) { fail(Error('Three.js yüklenemedi')); return; }
    const T = globalThis.THREE;
    try {
      globalThis.SOMASS_CATALOG_RENDERING?.releaseIdleRenderer?.();
      const created = createRoomRenderer(T, document, lowMemoryMode); renderer = created.renderer; lowMemoryMode = created.lowMemory;
      if (lowMemoryMode) { quality = 'flow'; qualitySelect.value = quality; }
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, lowMemoryMode ? 1 : 1.35));
      renderer.setClearColor('#e9ece4', 1);
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = !lowMemoryMode; renderer.shadowMap.type = T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
      viewport.append(renderer.domElement);
      renderer.domElement.addEventListener('webglcontextlost', contextLost, false);
      renderer.domElement.addEventListener('webglcontextrestored', contextRestored, false);
      renderer.domElement.setAttribute('tabindex', '0'); renderer.domElement.setAttribute('aria-label', '3D mekân. Fareyle döndürün, tekerlekle yaklaşın.');
      scene = new T.Scene(); scene.background = new T.Color('#e9ece4');
      camera3d = new T.PerspectiveCamera(42, 1, .5, 1000000);
      scene.add(new T.HemisphereLight('#fffdf5', '#bdbfb9', 2.05));
      sunlight = new T.DirectionalLight('#fffdf8', 2.8); sunlight.castShadow = true;
      sunlight.shadow.mapSize.set(1024, 1024); sunlight.shadow.bias = -.00015; sunlight.shadow.normalBias = .8;
      scene.add(sunlight); scene.add(sunlight.target);
      materials.wall = new T.MeshStandardMaterial({ color: '#e9e5da', roughness: .88 });
      const concreteMap=globalThis.SOMASS_DESIGN_MATERIALS.texture(T,'limewash',.42);concreteMap.repeat.set(1.8,5);materials.concrete=new T.MeshStandardMaterial({color:'#9f9e94',map:concreteMap,roughness:1});materials.concrete.addEventListener('dispose',()=>concreteMap.dispose());
      materials.plasterboard = new T.MeshStandardMaterial({ color: '#e4ddc8', roughness: .93 });
      materials.pending = new T.MeshStandardMaterial({ color: '#d5c9ad', roughness: .9 });
      materials.glass = new T.MeshPhysicalMaterial({ color: '#c1ded8', roughness: .13, metalness: .03, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false });
      materials.frame = new T.MeshStandardMaterial({ color: '#7c8373', roughness: .52, metalness: .25 });
      materials.upperBlack = new T.MeshStandardMaterial({ color: '#252525', roughness: .92 });
      materials.doorLeaf = new T.MeshStandardMaterial({ color: '#d4c3a5', roughness: .78 });
      materials.frostedGlass = new T.MeshPhysicalMaterial({ color: '#dce5e3', roughness: .78, metalness: 0, transmission: 0, thickness: 1.2, ior: 1.46, transparent: true, opacity: .84, side: T.DoubleSide, depthWrite: true });
      materials.doorHandle = new T.MeshStandardMaterial({ color: '#7a8176', roughness: .35, metalness: .7 });
      materials.track = new T.MeshStandardMaterial({ color: '#313a32', roughness: .52, metalness: .35 });
      materials.fireCabinet = new T.MeshStandardMaterial({ color: '#b74b42', roughness: .68, metalness: .14 });
      materials.fireCabinetPanel = new T.MeshStandardMaterial({ color: '#ece4da', roughness: .54, metalness: .12 });
      materials.socket = new T.MeshStandardMaterial({ color: '#f5f2e9', roughness: .55 });
      materials.hole = new T.MeshStandardMaterial({ color: '#74756c', roughness: .9 });
      materials.lamp = new T.MeshStandardMaterial({ color: '#fff4ce', emissive: '#ffdea3', emissiveIntensity: 1.8, roughness: .35 });
      initialized = true; bindNavigation(renderer.domElement);
      globalThis.SOMASS_3D_EDIT?.connect({canvas:renderer.domElement,scene,camera:camera3d,requestDraw,getPartitionGroup:id=>partitionGroups.get(id)});
      resize3d();setInteractionQuality(false);
    } catch (error) { fail(error); }
  }
  function disposeRoom() {
    partitionGroups.clear();
    const oldRoom = room, oldMaterials = extraMaterials, oldTexture = tileTexture;
    room = null; extraMaterials = []; tileTexture = null;
    const clean = dispose => { try { dispose(); } catch (error) { console.warn('SOMASS 3B kaynak temizliği:', error.message); } };
    if (oldRoom) {
      const objects = []; oldRoom.traverse(object => objects.push(object));
      for (const object of objects) {
        if (object.userData?.disposeDecor) clean(() => object.userData.disposeDecor());
        if (object.geometry && !object.userData?.somassCatalogInstance && !object.userData?.decorElement) clean(() => object.geometry.dispose());
      }
      clean(() => oldRoom.removeFromParent());
    }
    for (const material of oldMaterials) clean(() => material.dispose());
    if (oldTexture) clean(() => oldTexture.dispose());
  }
  function box(group, width, height, depth, x, y, z, angle, material, shadows = true) {
    if (width <= .001 || height <= .001 || depth <= .001) return null;
    const T = globalThis.THREE, mesh = new T.Mesh(new T.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z); mesh.rotation.y = -angle; mesh.castShadow = shadows; mesh.receiveShadow = true; group.add(mesh); return mesh;
  }
  function wallBox(frame, start, end, bottom, top, depth, normalOffset, material, shadows = true) {
    top=wallTopCm(model,frame.wall.id,top);if(top<=bottom+EPS)return null;
    const angle = Math.atan2(frame.uy, frame.ux);let last=null;
    for(const span of cutWallSpans(model,frame.wall.id,[{start,end}],frame.wall)){
      const mid=(span.start+span.end)/2,mesh=box(room,span.end-span.start,top-bottom,depth,frame.wall.a.x+frame.ux*mid-frame.uy*normalOffset,(bottom+top)/2,frame.wall.a.y+frame.uy*mid+frame.ux*normalOffset,angle,material,shadows);if(mesh){mesh.userData.wallId=frame.wall.id;last=mesh;}
    }
    return last;
  }
  function addWallPrism(points, height, material, hiddenCaps,faceCuts,bottomCm=0) {
    if (!points?.length || height <= EPS) return null;
    const T = globalThis.THREE, shape = new T.Shape();
    points.forEach((p, i) => i ? shape.lineTo(p.x, -p.y) : shape.moveTo(p.x, -p.y)); shape.closePath();
    let geometry = new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }); geometry.rotateX(-Math.PI / 2);
    if(hiddenCaps?.length||faceCuts?.length){const clipped=clipPrismJoinCaps(geometry,hiddenCaps,T,faceCuts);if(clipped!==geometry){geometry.dispose();geometry=clipped;}}
    const mesh = new T.Mesh(geometry, material);mesh.position.y=bottomCm; mesh.castShadow = true; mesh.receiveShadow = true; room.add(mesh); return mesh;
  }
  function makeFloor(b, points, closed = true, settingsOverride = null) {
    const T = globalThis.THREE, shape = new T.Shape();
    points.forEach((p, i) => i ? shape.lineTo(p.x, -p.y) : shape.moveTo(p.x, -p.y)); shape.closePath();
    const geometry = new T.ShapeGeometry(shape), positions = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const tile = settingsOverride || floorTileSettings(model);
    for (let i = 0; i < positions.count; i++) { const value = tileUV({ x: positions.getX(i), y: -positions.getY(i) }, tile); uv.setXY(i, value.u, value.v); }
    geometry.rotateX(-Math.PI / 2);
    const palette=globalThis.SOMASS_TILE_PALETTE;
    const material = new T.MeshStandardMaterial({ color: palette.tile, roughness: .94, side: T.DoubleSide }); extraMaterials.push(material);
    if (tile.enabled !== false && !tileTexture) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
      const ctx = canvas.getContext('2d'), gap = (tile.groutMm === undefined ? 2 : tile.groutMm) / 10, w = tile.widthCm || 80, h = tile.heightCm || 80;
      ctx.fillStyle = palette.grout; ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = palette.tile; ctx.fillRect(0, 0, 512 * w / (w + gap), 512 * h / (h + gap));
      const image=ctx.getImageData(0,0,512,512),base=[1,3,5].map(i=>parseInt(palette.tile.slice(i,i+2),16)),noise=globalThis.SOMASS_DESIGN_MATERIALS?.noise;if(noise)for(let y=0;y<512*h/(h+gap);y++)for(let x=0;x<512*w/(w+gap);x++){const cloud=(noise(x/58,y/65)-.5)*8+(noise(x/13,y/16)-.5)*2.4,speck=noise(x*.8,y*.8)>.87?-5:0,index=(y*512+x)*4;for(let c=0;c<3;c++)image.data[index+c]=Math.max(0,Math.min(255,base[c]+cloud+speck));}ctx.putImageData(image,0,0);
      tileTexture = new T.CanvasTexture(canvas); tileTexture.colorSpace = T.SRGBColorSpace;
      tileTexture.wrapS = tileTexture.wrapT = T.RepeatWrapping; tileTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    if (tile.enabled !== false && tileTexture) { material.map = tileTexture; material.color.set('#ffffff'); }
    const floor = new T.Mesh(geometry, material); floor.receiveShadow = true; floor.position.y = -.2; room.add(floor);
    // Readable counting guides follow the true pitch; the underlying texture
    // still represents the actual tile and editable grout separately.
    const tileHelpers = globalThis.SOMASS_TILE_FLOOR;
    if (tile.enabled !== false && tileHelpers) {
      const origin = tile.origin || { x: 0, y: 0 }, grout = (tile.groutMm === undefined ? 2 : tile.groutMm) / 10;
      const guides = tileHelpers.gridSegments(b, { origin, pitchX: (tile.widthCm || 80) + grout, pitchY: (tile.heightCm || 80) + grout, maxLines: 100 });
      const vertices = [];
      for (const segment of [...guides.vertical, ...guides.horizontal]) {
        const clipped = tileHelpers.clipSegmentToPolygon(segment.a, segment.b, points);
        for (const part of clipped) vertices.push(part.a.x, .5, part.a.y, part.b.x, .5, part.b.y);
      }
      if (vertices.length) {
        const guideGeometry = new T.BufferGeometry(); guideGeometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
        const guideMaterial = new T.LineBasicMaterial({ color: palette.grout, transparent: true, opacity: .52, depthWrite: false }); extraMaterials.push(guideMaterial);
        const guideLines = new T.LineSegments(guideGeometry, guideMaterial); guideLines.renderOrder = 1; room.add(guideLines);
      }
    }
    if (!closed) {
      const outline = new T.BufferGeometry().setFromPoints(points.map(p => new T.Vector3(p.x, .1, p.y)).concat([new T.Vector3(points[0].x, .1, points[0].y)]));
      const lineMat = new T.LineDashedMaterial({ color: '#a0ab90', dashSize: 14, gapSize: 10 }); extraMaterials.push(lineMat);
      const line = new T.Line(outline, lineMat); line.computeLineDistances(); room.add(line);
    }
  }
  function insideNormal(frame, b, side) {
    let nx = -frame.uy, nz = frame.ux;
    const midX = (frame.wall.a.x + frame.wall.b.x) / 2, midY = (frame.wall.a.y + frame.wall.b.y) / 2;
    if (nx * ((b.minX + b.maxX) / 2 - midX) + nz * ((b.minY + b.maxY) / 2 - midY) < 0) { nx = -nx; nz = -nz; }
    if (side === -1 || side === 'outside') { nx = -nx; nz = -nz; }
    return { x: nx, z: nz };
  }
  function makeSockets(installations, b, settings) {
    const T = globalThis.THREE;
    for (const socket of installations.sockets) {
      if(globalThis.SOMASS_ROOM_WALL_EDIT?.isOffsetVisible?.(model,socket.wallId,socket.offset)===false)continue;
      const frame = data().getWallFrame(model, socket.wallId); if (!frame) continue;
      const section = wallPlacement(model, socket.wallId), outside = socket.side === -1 || socket.side === 'outside';
      const normal = section.outward ? { x: -frame.uy * section.outwardSign * (outside ? 1 : -1), z: frame.ux * section.outwardSign * (outside ? 1 : -1) } : insideNormal(frame, b, socket.side);
      const offset = Math.max(0, Math.min(frame.length, socket.offset)), surface = section.outward ? (outside ? section.depth : 0) : settings.wallThicknessCm / 2;
      const panel = new T.Group(); panel.position.set(frame.wall.a.x + frame.ux * offset + normal.x * (surface + 1.3), socket.heightCm, frame.wall.a.y + frame.uy * offset + normal.z * (surface + 1.3));
      panel.rotation.y = Math.atan2(normal.x, normal.z);
      box(panel, 8.2, 8.2, 1.8, 0, 0, 0, 0, materials.socket, false);
      for (const x of [-1.7, 1.7]) {
        const hole = new T.Mesh(new T.CylinderGeometry(.65, .65, .12, 10), materials.hole); hole.rotation.x = Math.PI / 2; hole.position.set(x, 0, 1); panel.add(hole);
      }
      room.add(panel);
    }
  }
  function makeSafetyFixtures(b) {
    const helper=globalThis.SOMASS_FIRE_CABINET,T=globalThis.THREE;
    if(!helper)return;
    const palette={case:'#e9e5d7',recess:'#414640',reel:'#b62f31',hose:'#4f302c',hub:'#d5d4c8',hardware:'#999d91'};
    const cabinetMaterials={};
    for(const [role,color] of Object.entries(palette)){const material=new T.MeshStandardMaterial({color,roughness:role==='hardware'?.38:.7,metalness:role==='hardware'?.65:.18});cabinetMaterials[role]=material;extraMaterials.push(material);}
    cabinetMaterials.glass=new T.MeshPhysicalMaterial({color:'#b8d0cc',roughness:.13,metalness:.02,transparent:true,opacity:.14,depthWrite:false,side:T.DoubleSide});extraMaterials.push(cabinetMaterials.glass);
    function placeMesh(g,p,geometry,material){
      const mesh=new T.Mesh(geometry,material),along=(p.startCm+p.endCm)/2;
      mesh.position.set(g.wall.a.x+g.ux*along-g.uy*p.normalOffsetCm,(p.bottomCm+p.topCm)/2,g.wall.a.y+g.uy*along+g.ux*p.normalOffsetCm);
      mesh.rotation.y=-g.angle;mesh.castShadow=p.role!=='glass';mesh.receiveShadow=p.role!=='glass';mesh.userData={safetyFixtureId:g.fixture.id,cabinetPart:p.name};if(p.role==='glass')mesh.renderOrder=4;room.add(mesh);return mesh;
    }
    for (const fixture of model.safetyFixtures || []) {
      if (fixture.kind !== 'fire-cabinet') continue;
      const g=helper.resolveFixture(model,fixture);if(!g)continue;
      const frame={wall:g.wall,ux:g.ux,uy:g.uy};
      for(const p of helper.cabinetParts(model,fixture)){
        const width=p.endCm-p.startCm,height=p.topCm-p.bottomCm,material=cabinetMaterials[p.role]||cabinetMaterials.case;
        if(p.shape==='label'){
          const canvas=document.createElement('canvas');canvas.width=512;canvas.height=112;const ctx=canvas.getContext('2d');ctx.fillStyle='#b52e35';ctx.fillRect(0,0,512,112);ctx.fillStyle='#fff8e9';ctx.font='bold 70px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(p.text,256,59,480);
          const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
          const labelMaterial=new T.MeshStandardMaterial({map:texture,roughness:.7,side:T.DoubleSide});labelMaterial.addEventListener('dispose',()=>texture.dispose());extraMaterials.push(labelMaterial);
          const mesh=placeMesh(g,p,new T.PlaneGeometry(width,height),labelMaterial);if(g.sign<0)mesh.rotation.y+=Math.PI;mesh.castShadow=false;
        }else{
          placeMesh(g,p,cabinetMeshGeometry(T,p),material);
        }
      }
    }
  }
  function makeBeams() {
    const T = globalThis.THREE, beams = beamGeometry(model);
    if (!beams.length) return;
    const bandSurface=globalThis.SOMASS_BAND_SURFACE,bandMaterialCache=new Map();
    for (const beam of beams) {
      const banded=beam.finish?.layout==='wall-band',painted=beam.finish?.type==='paint'&&!banded,color=banded?'#e9e5da':painted?(/^#(?:343a33|171b16|20261f)$/i.test(beam.finish.color||'')?'#252525':beam.finish.color):'#c9c1ad';
      const material = banded?(bandSurface?.materialFor(T,materials.wall,bandSurface.styleForBeam?.(model,beam),bandMaterialCache,extraMaterials)||materials.wall):new T.MeshStandardMaterial({ color, roughness: painted ? .92 : .88, side: T.DoubleSide });
      const lineMaterial = new T.LineBasicMaterial({ color: banded?color:painted?color:'#81785f', depthWrite: false });
      if(!banded)extraMaterials.push(material);extraMaterials.push(lineMaterial);
      let mesh;
      if (beam.heightKnown) mesh = box(room, beam.length, beam.heightCm, beam.widthCm, beam.center.x, beam.bottomCm + beam.heightCm / 2, beam.center.y, beam.angle, material);
      else {
        // Only the surveyed lower face is represented until the beam height is known.
        const geometry = new T.PlaneGeometry(beam.length, beam.widthCm); geometry.rotateX(-Math.PI / 2);
        mesh = new T.Mesh(geometry, material); mesh.rotation.y = -beam.angle;
        mesh.position.set(beam.center.x, beam.bottomCm, beam.center.y); mesh.receiveShadow = true; room.add(mesh);
      }
      if (mesh) { mesh.receiveShadow = false; mesh.userData = { beamId: beam.id, representation: beam.representation, bottomCm: beam.bottomCm, topCm: beam.topCm }; }
      const points = [...beam.corners, beam.corners[0]].map(p => new T.Vector3(p.x, beam.bottomCm, p.y));
      const outline = new T.Line(new T.BufferGeometry().setFromPoints(points), lineMaterial); outline.renderOrder = 3;
      outline.userData = { beamId: beam.id, representation: 'underside-outline' }; room.add(outline);
    }
  }
  function makeTracks(installations, settings) {
    const T = globalThis.THREE; let actualLights = 0;
    for (const track of installations.tracks) {
      const dx = track.b.x - track.a.x, dz = track.b.y - track.a.y, length = Math.hypot(dx, dz); if (length < EPS) continue;
      const y = track.heightCm === null || track.heightCm === undefined ? settings.ceilingHeightCm - 8 : track.heightCm;
      const angle = Math.atan2(dz, dx), count = Math.min(40, Math.max(0, Math.round(track.spotCount)));
      box(room, length, 3.5, 4, (track.a.x + track.b.x) / 2, y, (track.a.y + track.b.y) / 2, angle, materials.track);
      for (let i = 0; i < count; i++) {
        const t = (i + .5) / count, x = track.a.x + dx * t, z = track.a.y + dz * t;
        const stem = new T.Mesh(new T.CylinderGeometry(.7, .7, 5, 8), materials.track); stem.position.set(x, y - 4, z); room.add(stem);
        const body = new T.Mesh(new T.CylinderGeometry(3.6, 4.1, 8, 16), materials.track); body.position.set(x, y - 10, z); body.castShadow = true; room.add(body);
        const lamp = new T.Mesh(new T.CircleGeometry(3.4, 16), materials.lamp); lamp.rotation.x = Math.PI / 2; lamp.position.set(x, y - 14.1, z); room.add(lamp);
        if (actualLights++ < 8) {
          const light = new T.SpotLight('#ffe6bd', 70000, Math.max(600, y * 2), Math.PI / 5, .65, 2);
          light.position.set(x, y - 14, z); light.target.position.set(x, 0, z); room.add(light); room.add(light.target);
        }
      }
    }
  }
  function makeCeilings(points) {
    const T = globalThis.THREE, surfaces = ceilingSurfaces(model, points);
    if (!surfaces.length) return;
    const material = new T.MeshStandardMaterial({ color: surfaces[0].color, roughness: .96, side: T.BackSide }); extraMaterials.push(material);
    for (const surface of surfaces) {
      const shape = new T.Shape();surface.points.forEach((p,i)=>i?shape.lineTo(p.x,-p.y):shape.moveTo(p.x,-p.y));shape.closePath();
      const geometry = new T.ShapeGeometry(shape);geometry.rotateX(-Math.PI/2);
      const mesh = new T.Mesh(geometry,material);mesh.position.y=surface.heightCm;mesh.castShadow=false;mesh.receiveShadow=true;
      mesh.userData={ceilingId:surface.id,ceiling:true};room.add(mesh);
    }
  }
  function rebuildScene() {
    if (!initialized || !data()) return;
    const T = globalThis.THREE, settings = readSettings(), installations = readInstallations(), b = planBounds(model);
    const signature = JSON.stringify([model.walls, model.cornerDetails, model.wallFaceDetails, model.rooms, model.wallEdits, model.wallHeights, model.structuralColumns, model.wallDisplay, model.safetyFixtures, model.neighborCurtain, model.beams, model.openings, model.objects, model.floorTiles, model.floorJoints, model.floorJointsEnabled, settings, installations]);
    if (signature === lastSignature) return; lastSignature = signature;if(renderer)renderer.shadowMap.needsUpdate=true;
    globalThis.SOMASS_CATALOG_RENDERING?.prune?.(model.objects);
    disposeRoom(); room = new T.Group(); scene.add(room);
    if (!b) return;
    const poly = polygonInfo();
    if (b.maxX - b.minX > EPS && b.maxY - b.minY > EPS) {
      if (poly && globalThis.SOMASS_TILE_FLOOR?.floorZones) {
        for (const zone of globalThis.SOMASS_TILE_FLOOR.floorZones(model, poly.points)) makeFloor(b, zone.points, true, zone.settings);
      } else makeFloor(b, poly ? poly.points : [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }], !!poly);
    }
    for (const floor of auxiliaryFloorPolygons(model)) makeFloor(b, floor.points, true);
    makeCeilings(poly?.points);
    if (model.floorJointsEnabled !== false) {
      const jointMaterial = new T.MeshBasicMaterial({ color: '#565c51', side: T.DoubleSide }), jointLineMaterial = new T.LineBasicMaterial({ color: '#50574b', depthWrite: false });
      extraMaterials.push(jointMaterial, jointLineMaterial);
      for (const source of model.floorJoints || []) {
        const joint = globalThis.SOMASS_FLOOR_JOINTS ? globalThis.SOMASS_FLOOR_JOINTS.resolveJoint(model, source) : source;
        const dx = joint.b.x - joint.a.x, dz = joint.b.y - joint.a.y, length = Math.hypot(dx, dz); if (length < EPS) continue;
        const geometry = new T.PlaneGeometry(length, joint.widthMm / 10); geometry.rotateX(-Math.PI / 2);
        const mesh = new T.Mesh(geometry, jointMaterial); mesh.rotation.y = -Math.atan2(dz, dx); mesh.position.set((joint.a.x + joint.b.x) / 2, .05, (joint.a.y + joint.b.y) / 2); mesh.renderOrder = 2; room.add(mesh);
        const lineGeometry = new T.BufferGeometry().setFromPoints([new T.Vector3(joint.a.x, .16, joint.a.y), new T.Vector3(joint.b.x, .16, joint.b.y)]);
        const line = new T.Line(lineGeometry, jointLineMaterial); line.renderOrder = 3; room.add(line);
      }
    }
    const skirting = installations.skirting, skirtingMat = new T.MeshStandardMaterial({ color: skirting.color, roughness: .78 }); extraMaterials.push(skirtingMat);
    const wallPlan = wallGeometryPlan(model), physicalBodies = globalThis.SOMASS_WALL_BODY?.wallBodies?.(model);
    const renderBodies=renderedWallBodies(model,physicalBodies||[],settings);
    const hiddenCapsByBody=new Map((globalThis.SOMASS_PRISM_JOINS?.hiddenEndCaps(renderBodies)||[]).map(item=>[item.bodyIndex,item.edges]));
    const faceCutsByBody=new Map((globalThis.SOMASS_PRISM_JOINS?.coplanarFaceCuts(renderBodies)||[]).map(item=>[item.bodyIndex,item.edges]));
    const cabinetRecesses=cabinetWallRecesses(model);
    const bandSurface=globalThis.SOMASS_BAND_SURFACE,bandMaterialCache=new Map();
    const paintedMaterial=(base,style)=>bandSurface?.materialFor(T,base,style,bandMaterialCache,extraMaterials)||base;
    const bodiesByWall = physicalBodies ? new Map() : null;
    renderBodies.forEach((body,index)=>{if(!bodiesByWall.has(body.wallId))bodiesByWall.set(body.wallId,[]);bodiesByWall.get(body.wallId).push({...body,hiddenCaps:hiddenCapsByBody.get(index),faceCuts:faceCutsByBody.get(index)});});
    for (const w of wallPlan.walls) {
      if (w.kind === 'passage') continue;
      const frame = data().getWallFrame(wallPlan, w.id); if (!frame) continue;
      const baseWallMaterial = w.measured === false ? materials.pending : w.material === 'plasterboard' ? materials.plasterboard : materials.wall;
      const wallMaterial = paintedMaterial(baseWallMaterial,bandSurface?.styleForWall(model,w,wallPlan,physicalBodies));
      const openings = wallPlan.openings.filter(o => o.wallId === w.id), glazed = openings.some(o => o.type === 'window'), bands = glazingBands(settings);
      const wallTop = wallTopCm(model,w.id,glazed ? bands.whiteTop : settings.ceilingHeightCm);
      const section = wallPlacement(model, w.id, wallPlan.walls);
      const solids = globalThis.SOMASS_WALL_BODY?.solidWallIntervals ? globalThis.SOMASS_WALL_BODY.solidWallIntervals(model, w.id, wallPlan.walls) : data().solidIntervals(wallPlan, w.id, true);
      for (const body of bodiesByWall?.get(w.id) || []) {
        const segments=globalThis.SOMASS_WALL_RECESSES?.splitBody(body,wallTop,cabinetRecesses)||[{points:body.points,bottomCm:0,topCm:wallTop}];
        for(const segment of segments){const mesh=addWallPrism(segment.points,segment.topCm-segment.bottomCm,wallMaterial,body.hiddenCaps,body.faceCuts,segment.bottomCm);if(mesh)mesh.userData.wallId=w.id;}
      }
      for (const interval of solids) {
        if (!bodiesByWall) wallBox(frame, interval.start, interval.end, 0, wallTop, section.depth, section.centerOffset, wallMaterial);
      }
      for (const lintel of doorwayLintels(wallPlan, w.id, wallTop, settings.doorHeightCm)) wallBox(frame, lintel.start, lintel.end, lintel.bottom, lintel.top, section.depth, section.centerOffset, wallMaterial);
      if (glazed && bands.blackTop > bands.whiteTop) wallBox(frame, 0, frame.length, bands.whiteTop, bands.blackTop, section.depth, section.centerOffset, materials.upperBlack);
      for (const o of openings) {
        if(globalThis.SOMASS_ROOM_WALL_EDIT?.isOpeningHidden?.(model,o))continue;
        if (o.type === 'window') {
          wallBox(frame, o.offset, o.offset + o.width, 1, bands.glassTop - 1, .8, section.centerOffset, materials.glass, false);
          wallBox(frame, o.offset, o.offset + o.width, bands.glassTop, bands.whiteTop, section.depth, section.centerOffset, wallMaterial);
          for (const h of [1, bands.glassTop - 1]) wallBox(frame, o.offset, o.offset + o.width, h - 1, h + 1, 3, section.centerOffset, materials.frame, false);
        } else {
          const technical = globalThis.SOMASS_DOORS?.doorTechnicalSettings?.(o, section.depth) || { jambWidthCm: 2, trimWidthCm: 0 };
          technical.trimLimits = globalThis.SOMASS_WALL_CLAD?.doorTrimLimits?.(model,o,section);
          const parts = globalThis.SOMASS_DOOR_3D.doorParts(o,frame,section,settings,technical);
          const doorMaterials={frame:materials.frame,leaf:materials.doorLeaf,leafGlass:materials.glass,leafFrostedGlass:materials.frostedGlass,handle:materials.doorHandle};
          for(const rawPart of parts){
            const bottom=rawPart.y-rawPart.height/2,originalTop=rawPart.y+rawPart.height/2,top=wallTopCm(model,w.id,originalTop);if(top<=bottom+EPS)continue;const part=top<originalTop-EPS?{...rawPart,height:top-bottom,y:(bottom+top)/2}:rawPart;
            const material=doorMaterials[part.role]||materials.frame,shadows=!['leafGlass','leafFrostedGlass'].includes(part.role),cuts=globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts?.(model,w.id,w)||[];
            const meshes=[];
            if(!cuts.length){const mesh=box(room,part.width,part.height,part.depth,part.x,part.y,part.z,part.angle,material,shadows);if(mesh)meshes.push(mesh);}
            else{for(const polygon of doorPartPolygons(model,frame,part)){const mesh=addWallPrism(polygon,part.height,material,null,null,part.y-part.height/2);if(mesh){mesh.castShadow=shadows;meshes.push(mesh);}}}
            for(const mesh of meshes){mesh.userData={doorId:o.id,doorPart:part.part,role:part.role};if(part.role==='leafFrostedGlass')mesh.receiveShadow=false;}
          }
        }
      }
      for (const post of glazingPostSpans(openings,frame.length)) wallBox(frame,post.start,post.end,0,bands.glassTop,3,section.centerOffset,materials.frame,false);
    }
    for(const segment of globalThis.SOMASS_INSTALLATIONS?.skirtingSegments?.(model)||[]){
      const dx=segment.b.x-segment.a.x,dz=segment.b.y-segment.a.y,length=Math.hypot(dx,dz);if(length<EPS)continue;
      const mesh=box(room,length,skirting.heightCm,segment.depthCm,(segment.a.x+segment.b.x)/2,skirting.heightCm/2,(segment.a.y+segment.b.y)/2,Math.atan2(dz,dx),skirtingMat,false);
      if(mesh)mesh.userData={skirtingWallId:segment.wallId,skirtingSide:segment.insideSign};
    }
    // The band colors actual opaque wall faces; no overlay planes or offset corners.
    for (const column of globalThis.SOMASS_ROOMS?.structuralColumnPolygons?.(model) || []) {
      const columnMesh=addWallPrism(chamferPolygon(column.points, column.columnAppearance?.chamferCm), settings.ceilingHeightCm, paintedMaterial(column.code==='K03'?materials.wall:materials.concrete,bandSurface?.styleForStructuralColumn(model,column,wallPlan)));if(columnMesh)columnMesh.userData.columnId=column.id;
    }
    const neighborCurtain=globalThis.SOMASS_DESIGN_MATERIALS?.neighborCurtain(model);if(neighborCurtain)room.add(globalThis.SOMASS_DECOR.build(T,neighborCurtain,model));
    for (const object of model.objects) {
      if(object.catalogProduct){globalThis.SOMASS_CATALOG_RENDERING?.attach?.(object,room,renderer,()=>{if(renderer)renderer.shadowMap.needsUpdate=true;requestDraw();});continue;}
      if(globalThis.SOMASS_DECOR?.isElement(object)){const group=globalThis.SOMASS_DECOR.build(T,object,model);group.position.y=globalThis.SOMASS_SUPPORT?.elevation(object,model)||0;room.add(group);partitionGroups.set(object.id,group);continue;}
      if(globalThis.SOMASS_PARTITIONS?.isPartition(object)){
        const group=new T.Group(),material=new T.MeshStandardMaterial({color:object.color||'#e9e5da',roughness:.9});extraMaterials.push(material);
        group.position.set(object.x,globalThis.SOMASS_SUPPORT?.elevation(object,model)||0,object.y);group.rotation.y=-object.rotation*Math.PI/180;group.userData={partitionObjectId:object.id};
        const mesh=box(group,object.w,object.heightCm,object.h,0,object.heightCm/2,0,0,material);if(mesh)mesh.userData={partitionObjectId:object.id};
        room.add(group);partitionGroups.set(object.id,group);continue;
      }
      const material = object.type === 'column' ? paintedMaterial(object.code==='K03'?materials.wall:materials.concrete,bandSurface?.styleForRoomColumn?.(model,object)) : materials.pending;
      const height = object.type === 'column' ? settings.ceilingHeightCm : (object.heightCm || 85);
      let objectMesh;if (object.type === 'column' && object.columnAppearance?.chamferCm > 0) objectMesh=addWallPrism(columnFootprint(object), height, material);
      else objectMesh=box(room, object.w, height, object.h, object.x, height / 2, object.y, object.rotation * Math.PI / 180, material);if(object.type==='column'&&objectMesh)objectMesh.userData.columnId=object.id;
      // Preserve the existing block mesh exactly, while exposing a floor-origin
      // instance handle to native and multi-object movement.
      if(object.type==='furniture'&&objectMesh){
        const group=new T.Group();group.name=object.label||'Mobilya';group.userData={genericFurnitureObjectId:object.id};
        group.position.set(object.x,0,object.y);group.rotation.y=-object.rotation*Math.PI/180;
        objectMesh.position.set(0,height/2,0);objectMesh.rotation.y=0;group.add(objectMesh);room.add(group);partitionGroups.set(object.id,group);
      }
    }
    makeBeams(); makeSockets(installations, b, settings); makeTracks(installations, settings); makeSafetyFixtures(b);
    const span = Math.max(b.maxX - b.minX, b.maxY - b.minY, settings.ceilingHeightCm), cx = (b.minX + b.maxX) / 2, cz = (b.minY + b.maxY) / 2;
    sunlight.position.set(cx - span * .5, span * 1.4 + settings.ceilingHeightCm, cz - span * .7); sunlight.target.position.set(cx, 0, cz);
    const shadow = sunlight.shadow.camera; shadow.left = shadow.bottom = -span; shadow.right = shadow.top = span; shadow.near = 1; shadow.far = span * 5; shadow.updateProjectionMatrix();
    if (!fitted) fitCamera(false);
  }
  function updateCamera() {
    if (!camera3d) return;
    const near=Math.max(.5,Math.min(10,orbit.radius*.002)),far=Math.max(10000,orbit.radius*4+2000);
    if(camera3d.near!==near||camera3d.far!==far){camera3d.near=near;camera3d.far=far;camera3d.updateProjectionMatrix();}
    const p = orbitPosition(orbit.target, orbit.radius, orbit.azimuth, orbit.polar);
    camera3d.position.set(p.x, p.y, p.z); camera3d.lookAt(orbit.target.x, orbit.target.y, orbit.target.z); camera3d.updateMatrixWorld();
  }
  function fitCamera(top) {
    interiorView = false;
    const b = planBounds(model); if (!b) return;
    const s = readSettings(), widthCm = Math.max(100, b.maxX - b.minX), depthCm = Math.max(100, b.maxY - b.minY);
    orbit.target = { x: (b.minX + b.maxX) / 2, y: top ? 0 : s.ceilingHeightCm * .32, z: (b.minY + b.maxY) / 2 };
    const halfAngle = Math.min(21 * Math.PI / 180, Math.atan(Math.tan(21 * Math.PI / 180) * Math.max(.2, viewWidth / viewHeight)));
    orbit.radius = Math.hypot(widthCm, depthCm, s.ceilingHeightCm) / 2 / Math.sin(halfAngle) * .85;
    orbit.polar = top ? .012 : .93; orbit.azimuth = top ? 0 : 2.35; fitted = true; requestDraw();
  }
  function setCeilingVisible(visible) {
    const next=data().setSettings(model,{ceilingVisible:!!visible});
    if(JSON.stringify(next)!==JSON.stringify(model)){commit();model=next;changed();}
    if(!visible&&interiorView)fitCamera(false);
    updateHeader();requestDraw();toast(visible?'Tavan gösteriliyor.':'Tavan gizlendi.');
  }
  function inspectCatalogProduct(id,top=false){const object=model.objects.find(o=>o.id===id&&(o.catalogProduct||globalThis.SOMASS_PARTITIONS?.isPartition(o)||globalThis.SOMASS_DECOR?.isElement(o)));if(!object)return;globalThis.SOMASS_CATALOG_RENDERING?.retry?.(id);lastSignature='';const h=object.catalogProduct?.heightCm||object.heightCm||80,span=Math.max(object.w,object.h,h,60);orbit={target:{x:object.x,y:(globalThis.SOMASS_SUPPORT?.elevation(object,model)||0)+(top?0:h*.45),z:object.y},radius:top?Math.max(span*2.8,readSettings().ceilingHeightCm+80):span*2.5,azimuth:top?0:Math.PI/4,polar:top?.012:1.08};interiorView=true;fitted=true;setView('3d');requestDraw();}
  function inspectBeam(){const next=beamInspectionOrbit(model);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function inspectEntrance(){const next=entranceInspectionOrbit(model);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function inspectDoors(){const next=doorInspectionOrbit(model);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function inspectSafetyFixture(id){const next=globalThis.SOMASS_FIRE_CABINET?.inspectionOrbit?.(model,id);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function inspectSideGlazing(){const next=globalThis.SOMASS_SIDE_GLAZING?.inspectionOrbit?.(model);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function inspectKitchenJunction(){const next=kitchenJunctionOrbit(model);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function inspectRoomBand(){const next=roomBandInspectionOrbit(model);if(!next)return;orbit=next;interiorView=false;fitted=true;setView('3d');requestDraw();}
  function lookAtCeiling() {
    const next = ceilingViewOrbit(polygonInfo()?.points, readSettings().ceilingHeightCm);
    if (!next) return;
    orbit=next;interiorView=true;fitted=true;setView('3d');requestDraw();
  }
  function resize3d() {
    if (!renderer || !active) return;
    const rect = viewport.getBoundingClientRect(); if (rect.width < 1 || rect.height < 1) return;
    viewWidth = rect.width; viewHeight = rect.height; renderer.setSize(viewWidth, viewHeight, false); camera3d.aspect = viewWidth / viewHeight; camera3d.updateProjectionMatrix(); requestDraw();
  }
  function requestDraw() {
    if (!active || !initialized || failed || framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false; if (!active || failed || !renderer) return;
      try { rebuildScene(); updateCamera(); globalThis.SOMASS_3D_EDIT?.beforeDraw(); renderer.render(scene, camera3d); } catch (error) { fail(error); }
    });
  }
  let focusPick=false,navigationMode='orbit',qualityTimer=null,interacting=false,quality=matchMedia('(max-width:760px)').matches?'flow':'balanced';
  const qualitySelect=document.createElement('select');qualitySelect.id='space3dQuality';qualitySelect.setAttribute('aria-label','3B görünüm kalitesi');qualitySelect.innerHTML='<option value="flow">Akıcı</option><option value="balanced">Dengeli</option><option value="detail">Ayrıntılı</option>';qualitySelect.value=quality;$('space3dFit').after(qualitySelect);qualitySelect.onchange=()=>{quality=qualitySelect.value;setInteractionQuality(false);};
  function setInteractionQuality(moving){clearTimeout(qualityTimer);interacting=!!moving;if(!renderer)return;const cap=quality==='detail'?2:quality==='balanced'?1.35:1,ratio=Math.min(globalThis.devicePixelRatio||1,moving?Math.min(cap,1):cap);if(renderer.getPixelRatio()!==ratio){renderer.setPixelRatio(ratio);resize3d();}renderer.shadowMap.enabled=quality!=='flow';if(!moving){renderer.shadowMap.needsUpdate=true;requestDraw();}else qualityTimer=setTimeout(()=>setInteractionQuality(false),180);}

  const focusButton=document.createElement('button');focusButton.id='space3dPickFocus';focusButton.type='button';focusButton.textContent='Noktaya yaklaş';focusButton.setAttribute('aria-pressed','false');$('space3dFit').before(focusButton);
  const panButton=document.createElement('button');panButton.id='space3dPanMode';panButton.type='button';panButton.textContent='Kaydır';panButton.setAttribute('aria-pressed','false');focusButton.before(panButton);
  focusButton.onclick=()=>{focusPick=!focusPick;focusButton.setAttribute('aria-pressed',String(focusPick));if(focusPick)toast('Yaklaşmak istediğin yüzeye veya zemine dokun.');};
  panButton.onclick=()=>{navigationMode=navigationMode==='pan'?'orbit':'pan';panButton.setAttribute('aria-pressed',String(navigationMode==='pan'));};
  function surfacePoint(event){const T=globalThis.THREE,r=viewport.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1),camera3d);const visible=[];room?.traverse(m=>{if(!m.isMesh||!m.visible)return;let p=m,show=true;while(p){if(!p.visible)show=false;p=p.parent;}if(show)visible.push(m);});const hit=ray.intersectObjects(visible,false)[0];if(hit)return hit.point;const ground=new T.Vector3();return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),ground);}
  function focusSurface(event){const point=surfacePoint(event);if(!point)return;orbit.target={x:point.x,y:point.y,z:point.z};orbit.radius=Math.max(130,Math.min(1000,orbit.radius*.42));interiorView=true;fitted=true;focusPick=false;focusButton.setAttribute('aria-pressed','false');globalThis.SOMASS_3D_EDIT?.select(null);requestDraw();}
  function bindNavigation(canvas3d) {
    canvas3d.addEventListener('contextmenu', event => event.preventDefault());
    canvas3d.addEventListener('pointerdown', event => {
      if(focusPick&&event.button===0){event.preventDefault();focusSurface(event);return;}
      setInteractionQuality(true);event.preventDefault(); canvas3d.focus({ preventScroll: true }); canvas3d.setPointerCapture(event.pointerId);
      pointers3d.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers3d.size === 2) {
        const p = [...pointers3d.values()]; pinch3d = { distance: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), radius: orbit.radius,center:{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2} }; drag3d = null;
      } else drag3d = { x: event.clientX, y: event.clientY, pan: navigationMode==='pan'||event.shiftKey || event.button === 1 || event.button === 2 };
    });
    canvas3d.addEventListener('pointermove', event => {
      if (!pointers3d.has(event.pointerId)) return;setInteractionQuality(true);
      pointers3d.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch3d && pointers3d.size === 2) {
        const p = [...pointers3d.values()], distance = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        orbit.radius = Math.max(30, Math.min(1e7, pinch3d.radius * pinch3d.distance / Math.max(1, distance)));const center={x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2},dx=center.x-pinch3d.center.x,dy=center.y-pinch3d.center.y,scale=2*orbit.radius*Math.tan(21*Math.PI/180)/Math.max(1,viewHeight);orbit.target.x+=(-Math.cos(orbit.azimuth)*dx-Math.sin(orbit.azimuth)*dy)*scale;orbit.target.z+=(Math.sin(orbit.azimuth)*dx-Math.cos(orbit.azimuth)*dy)*scale;pinch3d.center=center;requestDraw(); return;
      }
      if (!drag3d) return;
      const dx = event.clientX - drag3d.x, dy = event.clientY - drag3d.y; drag3d.x = event.clientX; drag3d.y = event.clientY;
      if (drag3d.pan || event.shiftKey) {
        const scale = 2 * orbit.radius * Math.tan(21 * Math.PI / 180) / Math.max(1, viewHeight);
        const right = { x: Math.cos(orbit.azimuth), z: -Math.sin(orbit.azimuth) }, forward = { x: -Math.sin(orbit.azimuth), z: -Math.cos(orbit.azimuth) };
        orbit.target.x += (-right.x * dx + forward.x * dy) * scale; orbit.target.z += (-right.z * dx + forward.z * dy) * scale;
      } else { orbit.azimuth -= dx * .006; orbit.polar = Math.max(.012, Math.min(interiorView ? Math.PI-.05 : Math.PI/2-.025, orbit.polar - dy * .005)); }
      requestDraw();
    });
    function release(event) { pointers3d.delete(event.pointerId); pinch3d = null; drag3d = null;setInteractionQuality(false); }
    canvas3d.addEventListener('pointerup', release); canvas3d.addEventListener('pointercancel', release);
    canvas3d.addEventListener('wheel', event => { setInteractionQuality(true);event.preventDefault();const point=surfacePoint(event),previous=orbit.radius;orbit.radius=Math.max(30,Math.min(1e7,orbit.radius*Math.exp(Math.max(-500,Math.min(500,event.deltaY))*.0013)));const factor=orbit.radius/previous;if(point){orbit.target.x=point.x+(orbit.target.x-point.x)*factor;orbit.target.y=point.y+(orbit.target.y-point.y)*factor;orbit.target.z=point.z+(orbit.target.z-point.z)*factor;}interiorView=true;requestDraw(); }, { passive: false });
    canvas3d.addEventListener('dblclick',event=>{event.preventDefault();focusSurface(event);});
    canvas3d.addEventListener('keydown', event => {
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.stopPropagation(); return; }
      if (event.key === 'ArrowLeft') orbit.azimuth += .08; else if (event.key === 'ArrowRight') orbit.azimuth -= .08;
      else if (event.key === 'ArrowUp') orbit.polar = Math.max(.012, orbit.polar - .07); else if (event.key === 'ArrowDown') orbit.polar = Math.min(interiorView ? Math.PI-.05 : Math.PI/2-.025, orbit.polar + .07);
      else if (event.key === '+' || event.key === '=') orbit.radius *= .9; else if (event.key === '-') orbit.radius *= 1.1; else if (event.key === 'Home') { fitCamera(false); return; } else return;
      event.preventDefault(); requestDraw();
    });
  }
  function setView(next) {
    globalThis.SOMASS_3D_EDIT?.cancelDrag();
    if (next === '3d' && failed) { lowMemoryMode = true; quality = 'flow'; qualitySelect.value = quality; release3d(); failed = false; $('space3dError').hidden = true; }
    active = next === '3d'; host.hidden = !active; $('canvasWrap').classList.toggle('space-3d-active', active);
    $('space2dButton').classList.toggle('is-active', !active); $('space3dButton').classList.toggle('is-active', active);
    $('space2dButton').setAttribute('aria-pressed', String(!active)); $('space3dButton').setAttribute('aria-pressed', String(active));
    if (active) { initialize(); updateHeader(); resize3d(); requestDraw(); } else if (fullscreen) toggleFullscreen(false);
    globalThis.SOMASS_3D_EDIT?.refresh();
    globalThis.SOMASS_OBJECT_ACTIONS?.refresh();
  }
  function toggleFullscreen(force) {
    fullscreen = typeof force === 'boolean' ? force : !fullscreen;
    host.classList.toggle('is-fullscreen', fullscreen); $('space3dExpand').textContent = fullscreen ? '×' : '⤢';
    $('space3dExpand').setAttribute('aria-label', fullscreen ? '3D görünümünü küçült' : '3D görünümünü büyüt'); resize3d();
  }
  $('space2dButton').onclick = () => setView('2d'); $('space3dButton').onclick = () => setView('3d'); $('space3dBack').onclick = () => setView('2d');
  $('space3dEntranceView').onclick = inspectEntrance;
  $('space3dDoorView').onclick = inspectDoors;
  $('space3dCeilingView').onclick = lookAtCeiling;
  $('space3dCeilingToggle').onclick = () => setCeilingVisible(readSettings().ceilingVisible === false);
  $('space3dAxon').onclick = () => fitCamera(false); $('space3dTop').onclick = () => fitCamera(true); $('space3dFit').onclick = () => fitCamera(orbit.polar < .04); $('space3dExpand').onclick = () => toggleFullscreen();
  $('space3dHeightForm').onsubmit = event => {
    event.preventDefault();
    try {
      const entered = num($('space3dCeiling').value);
      if (!Number.isFinite(entered) || entered < 150 || entered > 2000) throw Error('Tavan yüksekliğini 150–2.000 cm arasında yaz.');
      if (entered < glazingBands(readSettings()).whiteTop) throw Error('Tavan, teyitli cam ve beyaz bandın toplam yüksekliğinden kısa olamaz.');
      const next = data().setSettings(model, { ceilingHeightCm: entered, ceilingHeightConfirmed: true });
      commit(); model = next; changed(); updateHeader(); requestDraw(); toast('Tavan ölçüsü kaydedildi.');
    } catch (error) { toast(error.message); }
  };
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && fullscreen) toggleFullscreen(false); });
  new ResizeObserver(resize3d).observe(viewport);
  const previousRender = render;
  render = function () { previousRender(); requestDraw(); };
  const previousPanels = renderPanels;
  renderPanels = function () { previousPanels(); updateHeader(); requestDraw(); };
  function captureShareView() {
    initialize();
    if (failed || !renderer) throw Error('3B görünüm açılamadı; müşteri dosyası hazırlanmadı.');
    rebuildScene(); updateCamera();
    if (!room) throw Error('Paylaşılacak 3B yerleşim bulunamadı.');
    room.updateMatrixWorld(true);
    return {root:room,renderer,settings:readSettings(),camera:JSON.parse(JSON.stringify(orbit))};
  }
  globalThis.SOMASS_SPACE_3D = { ...pure, setView, lookAtCeiling, inspectBeam, inspectEntrance, inspectDoors, inspectSafetyFixture, inspectSideGlazing, inspectKitchenJunction, inspectRoomBand, inspectCatalogProduct, setCeilingVisible, fit: () => fitCamera(false), refresh: () => { updateHeader(); requestDraw(); }, getCamera: () => JSON.parse(JSON.stringify(orbit)), captureShareView, retry:retry3d, interaction:setInteractionQuality,isFocusing:()=>focusPick,isPanning:()=>navigationMode==='pan',isActive: () => active };
  updateHeader();
})();
