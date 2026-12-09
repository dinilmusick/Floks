export type SocketType = 'input' | 'output';
export interface Socket { id:string; label:string; type:SocketType; dataType?:string; direction?:string; offset?:{x:number;y:number}; [key:string]:any; }
export interface GraphNode { id:string; type:string; label?:string; name?:string; position:{x:number;y:number}; width?:number;height?:number;inputs?:Socket[];outputs?:Socket[];[key:string]:any; }
export interface GraphEdge { id:string; source:string;sourceSocket:string;target:string;targetSocket:string;label?:string;color?:string;wireType?:string;locked?:boolean;[key:string]:any; }
export interface ViewportState {panX:number;panY:number;zoom:number}
export interface NodeGraphConfig {minZoom?:number;maxZoom?:number;gridSize?:number;snapToGrid?:boolean;wireStyle?:'bezier'|'straight'|'step';tracingEnabled?:boolean;magneticTracesEnabled?:boolean;autoSolidify?:boolean;traceCutoffDistance?:number;ghostRoutingEnabled?:boolean;ghostScenarioCount?:number;ghostDecayMs?:number}
export interface NodeDefinition {type:string;label:string;description?:string;category?:string;inputs?:Array<{id:string;label?:string;dataType?:string;[key:string]:any}>;outputs?:Array<{id:string;label?:string;dataType?:string;[key:string]:any}>;[key:string]:any}
export interface NodeSocketDescriptor extends Socket {socketId?:string;handleCategory?:string;signalType?:string;polarity?:string;[key:string]:any}
export interface NodeSocketsResult {inputs:NodeSocketDescriptor[];outputs:NodeSocketDescriptor[];[key:string]:any}
export interface SpaceNode extends GraphNode { position:any; }
export interface ContainerNode extends SpaceNode {containerType?:string;audioFormat?:string}
export interface ModuleNode extends SpaceNode {innerNodes?:SpaceNode[]}
export interface TriggerNode extends SpaceNode {intervalBeats?:number}
export interface EffectNode extends SpaceNode {radius?:number;effectType?:string;compressorConfig?:any;multibandCompressorConfig?:any;limiterConfig?:any;reverbConfig?:any;delayConfig?:any;saturationConfig?:any}
export interface RecorderNode extends SpaceNode {isArmed?:boolean;recordingMode?:string;isRecording?:boolean;peaks?:number[]}
export interface Node2DSpriteSetting {spriteName:string;iconName:string;accentColor:string;glowColor:string;[key:string]:any}
export interface NodeConnection {id?:string;fromNodeId:string;toNodeId:string;fromSocketId?:string;toSocketId?:string;fromPort?:string;toPort?:string;[key:string]:any}
export interface SolidConnection extends NodeConnection {}
export interface ViewLink {[key:string]:any}
export interface Trace {id:string;sourceNodeId:string;targetNodeId:string;sourceHandleId:string;targetHandleId:string;wireType:string;spatialScore:number;[key:string]:any}
export interface Landmark {id:string;name?:string;camera?:any;[key:string]:any}
export interface MagneticTraceRecord {id:string;sourceNodeId:string;sourceSocketId:string;targetNodeId:string;targetSocketId:string;wireType:string;color:string;pathD:string;midpoint:{x:number;y:number};distance:number}
export interface GhostNodeRecord {[key:string]:any}
export interface GhostTraceRecord {[key:string]:any}
export interface PredictiveGhostNode {[key:string]:any}
export interface PredictiveTrace {[key:string]:any}
export interface GraphSettings {[key:string]:any}
export interface UniversalSocketDefinition {[key:string]:any}
export interface BaseViewWindow {[key:string]:any}
export interface UIAuthoringValidation {[key:string]:any}
export class BaseNode { [key:string]:any; constructor(props:Record<string,any>={}){Object.assign(this,props)} }
const FLOKS_COORD_SCALE = 40;
function resolveSocketNudge(node: any, socketId: string, isOutput: boolean): { x: number; y: number } {
  const fromMap = node?.socketOffsets?.[socketId];
  if (fromMap && (typeof fromMap.x === 'number' || typeof fromMap.y === 'number')) {
    return { x: Number(fromMap.x ?? 0), y: Number(fromMap.y ?? 0) };
  }
  const list = isOutput ? (node?.outputs ?? []) : (node?.inputs ?? []);
  const match = list.find((s: any) => (s.socketId ?? s.id) === socketId);
  if (match?.offset && (typeof match.offset.x === 'number' || typeof match.offset.y === 'number')) {
    return { x: Number(match.offset.x ?? 0), y: Number(match.offset.y ?? 0) };
  }
  return { x: 0, y: 0 };
}
function getNode2DCenter(node: any): { x: number; y: number } {
  const p = node?.position;
  if (Array.isArray(p)) {
    return { x: Number(p[0] ?? 0) * FLOKS_COORD_SCALE, y: Number(p[2] ?? p[1] ?? 0) * FLOKS_COORD_SCALE };
  }
  return { x: Number(p?.x ?? 0), y: Number(p?.y ?? 0) };
}
export class GraphNodeParent extends BaseNode {
  static calculateConstrainedSocketOffset(node: any, socketId: string, isOutput: boolean, index: number, total: number, clearance = 14) {
    const halfW = Number(node?.width ?? node?.size?.width ?? 150) / 2;
    const h = Number(node?.height ?? node?.size?.height ?? 100);
    const halfH = h / 2;
    const pitch = Math.min(40, Math.max(60, h * 2 - 40) / Math.max(1, total));
    const effectiveClearance = Math.max(12, clearance);
    const baseX = isOutput ? halfW + effectiveClearance : -halfW - effectiveClearance;
    const baseY = (index - (Math.max(1, total) - 1) / 2) * pitch;
    const nudge = resolveSocketNudge(node, socketId, isOutput);
    let x = baseX + nudge.x;
    const y = baseY + nudge.y;
    const minMargin = 4;
    if (x > -halfW - minMargin && x < halfW + minMargin && y > -halfH - minMargin && y < halfH + minMargin) {
      x = isOutput ? halfW + Math.max(minMargin, effectiveClearance / 2) : -halfW - Math.max(minMargin, effectiveClearance / 2);
    }
    return { x, y };
  }
}
export class GraphWireParent { [key:string]:any; constructor(props:Record<string,any>={}){Object.assign(this,props)} }
export const SIGNAL_TYPES={AUDIO_STEREO:{colorStr:'#00ffff'},AUDIO_MONO:{colorStr:'#38bdf8'},AUDIO_PACKET:{colorStr:'#818cf8'},TRIGGER:{colorStr:'#eab308'},MIDI_STREAM:{colorStr:'#ec4899'},MIDI_PACKET:{colorStr:'#f43f5e'},CURVE_STREAM:{colorStr:'#10b981'},CURVE_PACKET:{colorStr:'#34d399'},COMPONENT:{colorStr:'#a855f7'},trigger:{colorStr:'#eab308'}} as const;
export function canvasToScreen(x:number,y:number,v:ViewportState){return{x:x*v.zoom+v.panX,y:y*v.zoom+v.panY}}
export function zoomAtPoint(mx:number,my:number,d:number,v:ViewportState,c:NodeGraphConfig={}){const z=Math.max(c.minZoom??.25,Math.min(c.maxZoom??2.5,v.zoom+d));const gx=(mx-v.panX)/v.zoom,gy=(my-v.panY)/v.zoom;return{zoom:z,panX:mx-gx*z,panY:my-gy*z}}
export function isNodeInCenterDeadZone(n:GraphNode,v:ViewportState,w:number,h:number,r=.35){const x=(n.position.x+(n.width??130)/2)*v.zoom+v.panX,y=(n.position.y+(n.height??130)/2)*v.zoom+v.panY;return Math.hypot(x-w/2,y-h/2)<=Math.min(w,h)*r}
export function getCenterPanForNode(n:GraphNode,v:ViewportState,w:number,h:number){return{panX:Math.round(w/2-(n.position.x+(n.width??130)/2)*v.zoom),panY:Math.round(h/2-(n.position.y+(n.height??130)/2)*v.zoom)}}
export function getNodesInSelection(sx:number,sy:number,ex:number,ey:number,nodes:GraphNode[],v:ViewportState){const a=(sx-v.panX)/v.zoom,b=(sy-v.panY)/v.zoom,c=(ex-v.panX)/v.zoom,d=(ey-v.panY)/v.zoom,minX=Math.min(a,c),maxX=Math.max(a,c),minY=Math.min(b,d),maxY=Math.max(b,d);return nodes.filter(n=>n.position.x<maxX&&n.position.x+(n.width??150)>minX&&n.position.y<maxY&&n.position.y+(n.height??100)>minY).map(n=>n.id)}
export function calculateSocketCoordinates(baseY:number,o:{cardWidth:number;cardHeight?:number;isOutput:boolean;clearance?:number;nudge?:{x:number;y:number}}){const q=Math.max(12,o.clearance??14),n=o.nudge??{x:0,y:0},h=o.cardWidth/2,b=o.isOutput?h+q:-h-q;let x=b+n.x,y=baseY+n.y;const hh=(o.cardHeight??80)/2;if(x>-h-4&&x<h+4&&y>-hh-4&&y<hh+4)x=o.isOutput?h+Math.max(4,q/2):-h-Math.max(4,q/2);return{baseX:b,effectiveX:x,effectiveY:y,nudge:{x:x-b,y:y-baseY}}}
export const getBeamPoints=(n:{x:number;y:number},bw=5,hw=1.2)=>{const vx=-n.x,vy=-n.y,d=Math.hypot(vx,vy);if(d<1)return'';const px=-vy/d,py=vx/d;return (-px*hw)+','+(-py*hw)+' '+(px*hw)+','+(py*hw)+' '+(vx+px*bw)+','+(vy+py*bw)+' '+(vx-px*bw)+','+(vy-py*bw)}
export function describeSvgArc(x1:number,y1:number,x2:number,y2:number,r:number){return 'M '+x1+' '+y1+' A '+r+' '+r+' 0 0 1 '+x2+' '+y2}
export function getNodeSockets(n:SpaceNode):NodeSocketsResult{return{inputs:(n.inputs??[]).map((s:any)=>({...s,socketId:s.socketId??s.id})),outputs:(n.outputs??[]).map((s:any)=>({...s,socketId:s.socketId??s.id}))}}
export class ConnectionRuleStore {private static ready=false;private static defs=new Map<string,NodeDefinition>();static isInitialized(){return this.ready}static initializeDefaults(){this.ready=true}static registerNodeType(d:NodeDefinition){this.defs.set(d.type,d)}static getNodeType(t:string){return this.defs.get(t)}static listNodeTypes(){return[...this.defs.values()]}static getCompatibleNodeTypes(source:any,defs?:NodeDefinition[]){const all=defs??[...this.defs.values()];return all.filter(d=>(source.direction==='OUTPUT'?d.inputs:d.outputs)?.some((s:any)=>!source.dataType||source.dataType==='ANY'||!s.dataType||s.dataType==='ANY'||s.dataType===source.dataType))}static canConnect(a:any,b:any){if(a.direction===b.direction)return false;if(a.dataType==='ANY'||b.dataType==='ANY')return true;return !a.dataType||!b.dataType||a.dataType===b.dataType}}
export class MagneticGraphManager {
  private landmarks: Landmark[] = [];
  constructor(public cutoffDistance = 320) {}
  computeTraces(nodes: SpaceNode[]): Trace[] {
    const out: Trace[] = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const a: any = nodes[i];
        const b: any = nodes[j];
        const aCenter = getNode2DCenter(a);
        const bCenter = getNode2DCenter(b);
        const aClearance = a.type === 'arrangement' || a.type === 'code' ? 16 : 14;
        const bClearance = b.type === 'arrangement' || b.type === 'code' ? 16 : 14;
        const aOutputs = getNodeSockets(a).outputs;
        const bInputs = getNodeSockets(b).inputs;
        for (let oi = 0; oi < aOutputs.length; oi++) {
          const ao: any = aOutputs[oi];
          const aoId = ao.socketId ?? ao.id;
          const aoOff = GraphNodeParent.calculateConstrainedSocketOffset(a, aoId, true, oi, aOutputs.length, aClearance);
          const p1x = aCenter.x + aoOff.x;
          const p1y = aCenter.y + aoOff.y;
          for (let ii = 0; ii < bInputs.length; ii++) {
            const bi: any = bInputs[ii];
            const biId = bi.socketId ?? bi.id;
            const compatible = ConnectionRuleStore.canConnect(
              { direction: 'OUTPUT', dataType: String(ao.dataType ?? ao.signalType ?? 'ANY').toUpperCase() },
              { direction: 'INPUT', dataType: String(bi.dataType ?? bi.signalType ?? 'ANY').toUpperCase() }
            );
            if (!compatible) continue;
            const biOff = GraphNodeParent.calculateConstrainedSocketOffset(b, biId, false, ii, bInputs.length, bClearance);
            const p2x = bCenter.x + biOff.x;
            const p2y = bCenter.y + biOff.y;
            const d = Math.hypot(p1x - p2x, p1y - p2y);
            if (d > this.cutoffDistance) continue;
            out.push({
              id: `trace-${a.id}:${aoId}->${b.id}:${biId}`,
              sourceNodeId: a.id,
              targetNodeId: b.id,
              sourceHandleId: aoId,
              targetHandleId: biId,
              wireType: ao.signalType ?? ao.dataType ?? 'DEFAULT',
              spatialScore: d,
            });
          }
        }
      }
    }
    return out.sort((x, y) => x.spatialScore - y.spatialScore);
  }
  resolveAutoSolidification(_nodes: SpaceNode[], traces: Trace[], connections: NodeConnection[]) {
    return traces.filter((t) => !connections.some((c) => {
      if (c.fromNodeId !== t.sourceNodeId || c.toNodeId !== t.targetNodeId) return false;
      const fromSock = c.fromSocketId || c.fromPort;
      const toSock = c.toSocketId || c.toPort;
      if (!fromSock && !toSock) return true;
      return (!fromSock || fromSock === t.sourceHandleId) && (!toSock || toSock === t.targetHandleId);
    }));
  }
  saveLandmark(name: string, camera: any) {
    const lm: any = { id: 'landmark-' + Date.now(), name, camera: { ...camera } };
    this.landmarks.push(lm);
    return lm;
  }
  getLandmarks() {
    return [...this.landmarks];
  }
}
export class GhostStore {private static instance=new GhostStore();ghostNodes:any[]=[];ghostTraces:any[]=[];selectedNodeIds:string[]=[];scenarioIndex=0;hoveredGhostId:string|null=null;isActive=false;private listeners=new Set<()=>void>();static getInstance(){return this.instance}subscribe(cb:()=>void){this.listeners.add(cb);return()=>{this.listeners.delete(cb)}}private emit(){this.listeners.forEach(cb=>cb())}setPredictions(nodes:any[],traces:any[],selected:string[]){this.ghostNodes=nodes;this.ghostTraces=traces;this.selectedNodeIds=selected;this.isActive=nodes.length>0;this.emit()}getActiveGhostNodes(){return this.ghostNodes}getActiveGhostTraces(){return this.ghostTraces}setHoveredGhostId(id:string|null){this.hoveredGhostId=id;this.emit()}cycleScenario(count=3){this.scenarioIndex=(this.scenarioIndex+1)%Math.max(1,count);this.emit()}clear(){this.ghostNodes=[];this.ghostTraces=[];this.isActive=false;this.emit()}}
export function inferGhostNodes(nodes:GraphNode[],defs:NodeDefinition[],options:{scenarioCount:number}){return defs.slice(0,Math.max(1,options.scenarioCount)).map((d,i)=>({id:'ghost-'+d.type+'-'+i,nodeType:d.type,label:d.label,position:{x:(nodes[0]?.position?.x??0)+(i+1)*220,y:nodes[0]?.position?.y??0},size:{width:150,height:100},inputs:d.inputs??[],outputs:d.outputs??[],sourceNodeId:nodes[0]?.id??'',socketMappings:[]}))}
export function resolveGhostLayout(ghosts:any[],_nodes:GraphNode[],_defs:NodeDefinition[]){return ghosts}
export function buildGhostTraces(_ghosts:any[],_nodes:GraphNode[]){return[]}
const PREDICTIVE_TRACE_COLORS:Record<string,string>={AUDIO_STEREO:'#00ffff',AUDIO_MONO:'#38bdf8',AUDIO_PACKET:'#818cf8',TRIGGER:'#eab308',MIDI_STREAM:'#ec4899',MIDI_PACKET:'#f43f5e',CURVE_STREAM:'#10b981',CURVE_PACKET:'#34d399',COMPONENT:'#a855f7',STRING:'#ff00ff',NUMBER:'#22c55e',BOOLEAN:'#ef4444',OBJECT:'#1d4ed8',ARRAY:'#14b8a6',DEFAULT:'#38bdf8'};
export function computePredictiveGraph(nodes:SpaceNode[],connections:NodeConnection[]=[],scenarioIndex=0,availableNodeTypes?:NodeDefinition[]){
  const ghostNodes:PredictiveGhostNode[]=[];
  const traces:PredictiveTrace[]=[];
  const selectedNodesWithGhosts=new Map<string,PredictiveGhostNode[]>();
  if(!nodes||nodes.length===0)return{ghostNodes,traces,selectedNodesWithGhosts};
  const outgoingCount=new Map<string,number>();
  const incomingCount=new Map<string,number>();
  for(const c of connections as any[]){
    const fn=c.fromNodeId??c.source??'',tn=c.toNodeId??c.target??'';
    const fs=c.fromSocketId||c.fromPort||c.sourceSocket||'',ts=c.toSocketId||c.toPort||c.targetSocket||'';
    if(fn)outgoingCount.set(`${fn}:${fs}`,(outgoingCount.get(`${fn}:${fs}`)||0)+1);
    if(tn)incomingCount.set(`${tn}:${ts}`,(incomingCount.get(`${tn}:${ts}`)||0)+1);
  }
  const candidateDefs:NodeDefinition[]=(availableNodeTypes&&availableNodeTypes.length>0)?availableNodeTypes:ConnectionRuleStore.listNodeTypes();
  for(const parent of nodes as any[]){
    const parentGhosts:PredictiveGhostNode[]=[];
    const rawPos=parent.position;
    const is2D=!Array.isArray(rawPos);
    const px=is2D?Number(rawPos?.x??0):Number(rawPos?.[0]??0);
    const pz=is2D?Number(rawPos?.y??0):Number(rawPos?.[2]??rawPos?.[1]??0);
    const hGap=is2D?220:5.0,vGap=is2D?120:2.6;
    const inputs=(parent.inputs??[]).map((s:any)=>({id:s.socketId??s.id,label:s.label??s.id,dataType:String(s.dataType??s.signalType??'ANY').toUpperCase(),connectivity:s.connectivity??'single'}));
    const outputs=(parent.outputs??[]).map((s:any)=>({id:s.socketId??s.id,label:s.label??s.id,dataType:String(s.dataType??s.signalType??'ANY').toUpperCase(),connectivity:s.connectivity??'single'}));
    const leftSpecs:Array<{socket:any;def:NodeDefinition;matchSock:any;candIndex:number;total:number}>=[];
    const rightSpecs:Array<{socket:any;def:NodeDefinition;matchSock:any;candIndex:number;total:number}>=[];
    for(const inp of inputs){
      if(inp.connectivity!=='multi'&&(incomingCount.get(`${parent.id}:${inp.id}`)||0)>0)continue;
      const matches:Array<{def:NodeDefinition;sock:any}>=[];
      for(const def of candidateDefs){
        if(def.type===parent.type&&candidateDefs.length>1)continue;
        const m=(def.outputs??[]).find((o:any)=>ConnectionRuleStore.canConnect({handleCategory:'DATA',dataType:String(o.dataType||'ANY').toUpperCase(),direction:'OUTPUT'},{handleCategory:'DATA',dataType:inp.dataType,direction:'INPUT'}));
        if(m)matches.push({def,sock:m});
      }
      if(matches.length===0)continue;
      const idx=Math.abs(scenarioIndex)%matches.length;
      leftSpecs.push({socket:inp,def:matches[idx]!.def,matchSock:matches[idx]!.sock,candIndex:idx,total:matches.length});
    }
    for(const out of outputs){
      if(out.connectivity!=='multi'&&(outgoingCount.get(`${parent.id}:${out.id}`)||0)>0)continue;
      const matches:Array<{def:NodeDefinition;sock:any}>=[];
      for(const def of candidateDefs){
        if(def.type===parent.type&&candidateDefs.length>1)continue;
        const m=(def.inputs??[]).find((i:any)=>ConnectionRuleStore.canConnect({handleCategory:'DATA',dataType:out.dataType,direction:'OUTPUT'},{handleCategory:'DATA',dataType:String(i.dataType||'ANY').toUpperCase(),direction:'INPUT'}));
        if(m)matches.push({def,sock:m});
      }
      if(matches.length===0)continue;
      const idx=Math.abs(scenarioIndex)%matches.length;
      rightSpecs.push({socket:out,def:matches[idx]!.def,matchSock:matches[idx]!.sock,candIndex:idx,total:matches.length});
    }
    leftSpecs.forEach((spec,i)=>{
      const yOff=(i-(leftSpecs.length-1)/2)*vGap;
      const gx=px-hGap,gy=pz+yOff;
      const ghostId=`ghost-${parent.id}-in-${spec.socket.id}-${spec.candIndex}`;
      const proto:GraphNode={id:ghostId,type:spec.def.type,label:spec.def.label||spec.def.type,position:{x:gx,y:gy},inputs:(spec.def.inputs??[]).map((p:any)=>({id:p.id,label:p.label||p.name||p.id,type:'input',dataType:p.dataType})),outputs:(spec.def.outputs??[]).map((p:any)=>({id:p.id,label:p.label||p.name||p.id,type:'output',dataType:p.dataType})),data:(spec.def as any).metadata?{...(spec.def as any).metadata}:{}};
      const ghost:PredictiveGhostNode={id:ghostId,parentNodeId:parent.id,parentSocketId:spec.socket.id,parentSocketPolarity:'input',parentSocketSignalType:spec.socket.dataType,parentSocketLabel:spec.socket.label,label:spec.def.label||spec.def.type,description:spec.def.description||'',category:spec.def.category||'node',matchingSocketId:spec.matchSock.id,matchingSocketIndex:0,spawnType:spec.def.type,nodeType:spec.def.type,worldPosition:[gx,0,gy],candidateIndex:spec.candIndex,totalCandidates:spec.total,prototypeNode:proto,inputs:proto.inputs,outputs:proto.outputs,socketMappings:[]};
      parentGhosts.push(ghost);ghostNodes.push(ghost);
      traces.push({id:`ptrace-${ghostId}->${parent.id}:${spec.socket.id}`,ghostNodeId:ghostId,sourceNodeId:ghostId,sourceHandleId:spec.matchSock.id,targetNodeId:parent.id,targetHandleId:spec.socket.id,wireType:spec.socket.dataType,isFromGhostToParent:true,color:PREDICTIVE_TRACE_COLORS[spec.socket.dataType]||PREDICTIVE_TRACE_COLORS.DEFAULT});
    });
    rightSpecs.forEach((spec,i)=>{
      const yOff=(i-(rightSpecs.length-1)/2)*vGap;
      const gx=px+hGap,gy=pz+yOff;
      const ghostId=`ghost-${parent.id}-out-${spec.socket.id}-${spec.candIndex}`;
      const proto:GraphNode={id:ghostId,type:spec.def.type,label:spec.def.label||spec.def.type,position:{x:gx,y:gy},inputs:(spec.def.inputs??[]).map((p:any)=>({id:p.id,label:p.label||p.name||p.id,type:'input',dataType:p.dataType})),outputs:(spec.def.outputs??[]).map((p:any)=>({id:p.id,label:p.label||p.name||p.id,type:'output',dataType:p.dataType})),data:(spec.def as any).metadata?{...(spec.def as any).metadata}:{}};
      const ghost:PredictiveGhostNode={id:ghostId,parentNodeId:parent.id,parentSocketId:spec.socket.id,parentSocketPolarity:'output',parentSocketSignalType:spec.socket.dataType,parentSocketLabel:spec.socket.label,label:spec.def.label||spec.def.type,description:spec.def.description||'',category:spec.def.category||'node',matchingSocketId:spec.matchSock.id,matchingSocketIndex:0,spawnType:spec.def.type,nodeType:spec.def.type,worldPosition:[gx,0,gy],candidateIndex:spec.candIndex,totalCandidates:spec.total,prototypeNode:proto,inputs:proto.inputs,outputs:proto.outputs,socketMappings:[]};
      parentGhosts.push(ghost);ghostNodes.push(ghost);
      traces.push({id:`ptrace-${parent.id}:${spec.socket.id}->${ghostId}`,ghostNodeId:ghostId,sourceNodeId:parent.id,sourceHandleId:spec.socket.id,targetNodeId:ghostId,targetHandleId:spec.matchSock.id,wireType:spec.socket.dataType,isFromGhostToParent:false,color:PREDICTIVE_TRACE_COLORS[spec.socket.dataType]||PREDICTIVE_TRACE_COLORS.DEFAULT});
    });
    if(parentGhosts.length>0)selectedNodesWithGhosts.set(parent.id,parentGhosts);
  }
  return{ghostNodes,traces,selectedNodesWithGhosts};
}
