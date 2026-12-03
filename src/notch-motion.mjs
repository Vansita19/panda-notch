// Equal wings keep every control outside the physical camera cutout.
export function restingNotchWidth(notchWidth=180,timerRunning=false,taskCount=''){
 const camera=Number.isFinite(notchWidth)&&notchWidth>0?notchWidth:180;
 const countWing=typeof taskCount==='string'&&taskCount.length?24+6+taskCount.length*7+8:24;
 const wing=Math.max(timerRunning?74:24,countWing);
 return Math.ceil(camera+24+wing*2);
}
// One interruptible clip reveal keeps text at its real layout size.
// The native window reserves the painted extent until contraction finishes.
export const notchMotion = {open:280,close:260,unfold:380,tab:140,ease:'cubic-bezier(.22,1,.36,1)'};

// The DOM takes its final layout before paint. Offset each wing from that layout
// by the same half-width difference that drives the shell's symmetric clip.
export function animateNotchSides(surface,{edges,width,duration,easing}) {
 if (!duration || edges.every(edge=>edge.width===width)) return [];
 const sides=['.notch-side-tasks, .notch-corner-left, .rail-leading','.notch-side-timer, .notch-corner-right, .rail-menu'];
 const animations=[];
 for (const [index,selector] of sides.entries()) {
  const direction=index===0?-1:1;
  const frames=edges.map(({width:paintedWidth,offset,easing:segment})=>({
   translate:`${direction*(paintedWidth-width)/2}px`,
   ...(offset===undefined?{}:{offset}),...(segment?{easing:segment}:{})
  }));
  for (const node of surface.querySelectorAll(selector)) animations.push(node.animate(frames,{duration,easing}));
 }
 return animations;
}

// Each keyframe describes the painted edge as well as the anchor for anything below it.
function edgeKeyframes(start, end, phase, maxHeight) {
 if (phase === 'opening' && end.height > start.height) {
  const travel = end.height - start.height;
  const overshoot = Math.min(7, travel * .024, Math.max(0, maxHeight - end.height));
  return [
   {...start, offset: 0, easing: 'cubic-bezier(.20,.77,.34,1)'},
   {height: end.height + overshoot, width: end.width, radius: 20,
    offset: .68, easing: 'cubic-bezier(.28,0,.24,1)'},
   {...end, offset: 1}
  ];
 }
 if (phase === 'closing' && start.height > end.height) {
  return [
   {...start, offset: 0, easing: 'cubic-bezier(.28,0,.68,.52)'},
   {height: start.height + (end.height - start.height) * .2,
    width: start.width + (end.width - start.width) * .38,
    radius: 23, offset: .28, easing: 'cubic-bezier(.3,.46,.22,1)'},
   {...end, offset: 1}
  ];
 }
 return [start, end];
}

export function createNotchMotion(surface,visual,resize,onRest,readStyle=getComputedStyle,layout=visual.firstElementChild,now=()=>performance.now(),onGeometry=(_geometry)=>{}){
 let animation=null,revision=0,box=0,boxWidth=0,target=null,lastOpen=null,lastWidth=null,lastTransitionKey=null,deadline=0,hostFrame=null;
 const reportSize=(height,open,width)=>{hostFrame={height,open,width};resize(height,open,width);};
 const cancel=()=>{animation?.cancel();animation=null;};
 const clip=(bottom,side=0,radius=14)=>`inset(0px ${Math.max(0,side)}px ${Math.max(0,bottom)}px ${Math.max(0,side)}px round 0px 0px ${radius}px ${radius}px)`;
 const insets=value=>{
  const parts=value?.match(/^inset\(([^)]*?)(?:\s+round\s|\))/)?.[1].trim().split(/\s+/).map(parseFloat);
  if(!parts?.length||parts.some(n=>!Number.isFinite(n)))return [0,0,0,0];
  return [parts[0],parts[1]??parts[0],parts[2]??parts[0],parts[3]??parts[1]??parts[0]];
 };
 function to(height,{open,duration,width=400,transitionKey,maxHeight=Infinity}){
  height=Math.ceil(height);width=Math.ceil(width);
  if(target===height&&lastOpen===open&&lastWidth===width&&lastTransitionKey===transitionKey&&(!animation||duration))return;
  // Observer refinements share the original gesture's deadline; they never add another full reveal.
  const stamp=now();
  const refining=animation&&lastOpen===open&&lastWidth===width&&lastTransitionKey===transitionKey;
  if(refining)duration=Math.min(duration,Math.max(0,deadline-stamp));
  deadline=stamp+duration;
  const paintedClip=readStyle(visual).clipPath;
  const token=++revision,[top,right,bottom,left]=insets(paintedClip);
  const radii=paintedClip?.match(/round\s+([^)/]+)/)?.[1].trim().split(/\s+/);
  const paintedRadius=parseFloat(radii?.[2] ?? radii?.[0]) || 14;
  const toggling=lastOpen!==null && lastOpen!==open;
  const previousReservation=animation?hostFrame:null;
  const phase=toggling ? (open ? 'opening' : 'closing') : 'resize';
  const visible=Math.max(0,box-top-bottom),visibleWidth=Math.max(0,boxWidth-left-right);
  cancel();target=height;lastOpen=open;lastWidth=width;lastTransitionKey=transitionKey;
  const edges=edgeKeyframes(
   {height:visible,width:visibleWidth,radius:paintedRadius},
   {height,width,radius:14},duration ? phase : 'resize',maxHeight
  );
  const paintedExtent=Math.max(...edges.map(edge=>edge.height));
  const reserved=Math.max(box,paintedExtent),reservedWidth=Math.max(boxWidth,width,visibleWidth);
  const end=clip(reserved-height,(reservedWidth-width)/2);
  const easing=edges.length>2?'linear':notchMotion.ease;
  visual.style.width=`${reservedWidth}px`;visual.style.position='relative';visual.style.left=`${(width-reservedWidth)/2}px`;
  // The canvas can retain its old dimensions without stretching its contents.
  if(layout){layout.style.width=`${width}px`;layout.style.marginInline='auto';}
  const finish=()=>{if(token!==revision)return;visual.style.clipPath=end;visual.style.height=`${reserved}px`;surface.style.height=`${reserved}px`;box=reserved;boxWidth=reservedWidth;delete surface.dataset.moving;cancel();reportSize(height,open,width);onRest();};
  const animate=!!box&&!!duration&&(Math.abs(visible-height)>=.5||Math.abs(visibleWidth-width)>=.5);
  onGeometry({edges,easing,width,height,duration:animate?duration:0,phase,open});
  if(!animate){finish();return;}
  box=reserved;boxWidth=reservedWidth;surface.style.height=`${reserved}px`;visual.style.height=`${reserved}px`;visual.style.clipPath=end;surface.dataset.moving='true';
  // Retain an in-flight native frame through a reversal. A new gesture from rest
  // reserves only its visible extent, even when the backing canvas was once taller.
  reportSize(Math.max(previousReservation?.height??0,paintedExtent),open,
   Math.max(previousReservation?.width??0,width,visibleWidth));
  const frames=edges.map(({height,width,radius,...timing})=>({
   clipPath:clip(reserved-height,(reservedWidth-width)/2,radius),...timing
  }));
  animation=visual.animate(frames,{duration,easing,fill:'both'});
  animation.onfinish=finish;
 }
 return {to,refreshSize(){if(hostFrame)resize(hostFrame.height,hostFrame.open,hostFrame.width);},dispose(){revision++;cancel();}};
}
