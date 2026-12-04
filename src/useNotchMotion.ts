import {useLayoutEffect,useRef,type RefObject} from 'react';
import {animateNotchSides,createNotchMotion,notchMotion} from './notch-motion.mjs';
import {host} from './bridge';
type NotchGeometry={width:number;view:string;navigation:boolean;toast?:boolean;measureHeight?:()=>number;availableHeight?:number;suspended?:boolean;pullReserve?:number;pullClearance?:number;sideReserve?:number};
export function useNotchMotion(surface:RefObject<HTMLDivElement|null>,visual:RefObject<HTMLDivElement|null>,layout:RefObject<HTMLDivElement|null>,open:boolean,closing:boolean,reduced:boolean,onRest:()=>void,geometry?:NotchGeometry,overlay?:RefObject<HTMLDivElement|null>){
 const overlayHeight=useRef(0),overlayAnimation=useRef<Animation|null>(null);
 const contentAnimation=useRef<Animation|null>(null);
 const sideAnimations=useRef<Animation[]>([]);
 const previousOpen=useRef(open);
 const recompute=useRef<(()=>void)|null>(null);
 const controller=useRef<any>(null);
 const currentGeometry={
  open,closing,reduced,onRest,measureHeight:geometry?.measureHeight,availableHeight:geometry?.availableHeight,
  pullReserve:geometry?.pullReserve??0,pullClearance:geometry?.pullClearance??0,sideReserve:geometry?.sideReserve??0
 };
 const latest=useRef(currentGeometry);
 latest.current=currentGeometry;
 const suspended=geometry?.suspended===true;
 useLayoutEffect(()=>{
  const frame=surface.current,canvas=visual.current,content=layout.current;
  if(suspended||!frame||!canvas||!content)return;
  controller.current=createNotchMotion(frame,canvas,(height:number,isOpen:boolean,width:number)=>{
   const style=getComputedStyle(frame);
   const safe=parseFloat(style.getPropertyValue('--safe-top'))||28;
   const frameHeight=height+(height>safe?16:0)+(overlayHeight.current?overlayHeight.current+8:0)+latest.current.pullReserve,available=latest.current.availableHeight;
   // Side notches occupy transparent host space. The central panel keeps its own width.
   const extraWidth=isOpen||frame.dataset.moving==='true'?latest.current.sideReserve:0;
   host('resize',{width:width+28+extraWidth,height:available!==undefined&&Number.isFinite(available)&&available>0?Math.min(frameHeight,available+15):frameHeight,open:isOpen,surfaceWidth:width,surfaceHeight:height});
  },()=>{
   if(!latest.current.open){contentAnimation.current?.cancel();contentAnimation.current=null;}
   latest.current.onRest();
  },getComputedStyle,content,()=>performance.now(),(geometry:{
   edges:{height:number;width:number;offset?:number;easing?:string}[];easing:string;width:number;height:number;duration:number;phase:string;open:boolean
  })=>{
   const {edges,easing,height,duration,phase,open:isOpen}=geometry;
   for(const animation of sideAnimations.current)animation.cancel();
   sideAnimations.current=animateNotchSides(frame,geometry);
   // The grip and notices stay attached to the painted edge, even during its rebound.
   const node=overlay?.current;
   overlayAnimation.current?.cancel();
   overlayAnimation.current=null;
   if(node){
    node.style.transform=`translateY(${height+8}px)`;
    if(duration){
     const keyframes=edges.map(edge=>({transform:`translateY(${edge.height+8}px)`,
      ...(edge.offset===undefined?{}:{offset:edge.offset}),...(edge.easing?{easing:edge.easing}:{})}));
     const animation=node.animate(keyframes,{duration,easing});
     overlayAnimation.current=animation;
     animation.onfinish=()=>{if(overlayAnimation.current===animation)overlayAnimation.current=null;};
    }
   }
   const body=content.querySelector?.<HTMLElement>('.open-content');
   if (!duration || !body) { contentAnimation.current?.cancel(); contentAnimation.current=null; return; }
   if (phase==='resize') return;
   // Sample an interrupted entrance/exit before cancelling it. The rail stays anchored.
   const painted=contentAnimation.current?getComputedStyle(body):null;
   const from={opacity:painted?.opacity??(isOpen?'0':'1'),
    transform:painted?.transform??(isOpen?'translateY(-8px)':'translateY(0)')};
   contentAnimation.current?.cancel();
   const animation=body.animate([from,
    {opacity:isOpen?1:0,transform:isOpen?'translateY(0)':'translateY(-5px)'}],
    {duration:duration*(isOpen ? .77 : .8),easing:isOpen?'cubic-bezier(.19,.8,.25,1)':'cubic-bezier(.28,0,.62,1)',fill:'both'});
   contentAnimation.current=animation;
   // The exit is held until the shell finishes closing and React removes the body.
   animation.onfinish=()=>{if(isOpen&&contentAnimation.current===animation){animation.cancel();contentAnimation.current=null;}};
  });
  return()=>{
   controller.current?.dispose();
   controller.current=null;
   contentAnimation.current?.cancel();
   contentAnimation.current=null;
   overlayAnimation.current?.cancel();
   overlayAnimation.current=null;
   frame.style.removeProperty('--screen-height');
   for(const animation of sideAnimations.current)animation.cancel();
   sideAnimations.current=[];
   frame.style.height='';
   delete frame.dataset.moving;
   Object.assign(canvas.style,{width:'',height:'',position:'',left:'',clipPath:''});
   Object.assign(content.style,{width:'',marginInline:''});
   if(overlay?.current)overlay.current.style.transform='';
  };
 },[suspended]);
 useLayoutEffect(()=>{
  const node=layout.current;if(suspended||!node)return;
  const update=()=>{
   // AppKit has captured the visible footprint. A content or notice resize
   // can be measured again if the grip returns to the notch.
   if(surface.current?.dataset.tearOffFootprint==='held')return;
   const state=latest.current,safe=parseFloat(getComputedStyle(node).getPropertyValue('--safe-top'))||28;
   const previousOverlay=overlayHeight.current;
   overlayHeight.current=Math.ceil(overlay?.current?.offsetHeight||0);
   const available=state.availableHeight,hasLimit=available!==undefined&&Number.isFinite(available)&&available>0;
   // The native frame has 15 extra pixels, while its lower padding consumes 16.
   const limit=hasLimit?Math.max(safe,available-state.pullClearance-(overlayHeight.current?overlayHeight.current+9:0)):Infinity;
   if(hasLimit)surface.current!.style.setProperty('--screen-height',`${limit}px`);
   else surface.current!.style.removeProperty('--screen-height');
   const width=surface.current!.offsetWidth;
   if(node.style.width!==`${width}px`){node.style.width=`${width}px`;node.style.marginInline='auto';}
   const height=state.closing&&!state.open?safe:Math.min(state.measureHeight?.()??node.offsetHeight,limit);
   // A newly visible pill cannot animate upward from below the physical display.
   const reserveAtEdge=overlayHeight.current>previousOverlay&&height>=limit;
   const instant=reserveAtEdge||!!node.closest('[data-resizing]')||state.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches;
   const opening=state.open && !previousOpen.current;
   previousOpen.current=state.open;
   const duration=state.open?(opening?notchMotion.unfold:notchMotion.open):notchMotion.close;
   controller.current?.to(height,{width,open:state.open,maxHeight:limit,duration:instant?0:duration,transitionKey:`${geometry?.view??''}:${geometry?.navigation?'navigation':'home'}`});
   if(overlayHeight.current!==previousOverlay)controller.current?.refreshSize();
  };
  // View and navigation changes must measure their final combined layout before paint.
  recompute.current=update;update();const observer=new ResizeObserver(update);observer.observe(node);if(surface.current)observer.observe(surface.current);
  return()=>{observer.disconnect();if(recompute.current===update)recompute.current=null;};
 },[open,closing,reduced,suspended,layout,geometry?.width,geometry?.view,geometry?.navigation,geometry?.measureHeight,geometry?.availableHeight,geometry?.toast,geometry?.pullClearance]);
 const pullReserve=currentGeometry.pullReserve,sideReserve=open||closing?currentGeometry.sideReserve:0;
 const priorReserve=useRef({pullReserve,sideReserve});
 useLayoutEffect(()=>{
  if(priorReserve.current.pullReserve===pullReserve&&priorReserve.current.sideReserve===sideReserve)return;
  const releasedPull=priorReserve.current.pullReserve>pullReserve;
  priorReserve.current={pullReserve,sideReserve};
  if(releasedPull)recompute.current?.();
  controller.current?.refreshSize();
 },[pullReserve,sideReserve]);
 useLayoutEffect(()=>{
  const node=overlay?.current;if(suspended||!node)return;
  const update=()=>{if(Math.ceil(node.offsetHeight)!==overlayHeight.current)recompute.current?.();};
  update();const observer=new ResizeObserver(update);observer.observe(node);
  return()=>observer.disconnect();
 },[suspended,overlay,geometry?.toast]);
}
