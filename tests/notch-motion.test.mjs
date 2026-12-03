import test from 'node:test';
import assert from 'node:assert/strict';
import {createNotchMotion} from '../src/notch-motion.mjs';
import * as notch from '../src/notch-motion.mjs';
function fixture(){
 const surface={style:{},dataset:{}}, visual={style:{},animations:[],animate(frames,options){const a={frames,options,cancelled:false,cancel(){this.cancelled=true;}};this.animations.push(a);return a;}};
 const sizes=[],rest=[];
 const motion=createNotchMotion(surface,visual,(h,open)=>sizes.push([h,open]),()=>rest.push(true),()=>({clipPath:visual.style.clipPath}));
 return {surface,visual,sizes,rest,motion};
}
test('open reserves space once and only clips; close trims the native window on completion',()=>{
 const f=fixture();f.motion.to(33,{open:false,duration:0});f.motion.to(360,{open:true,duration:260});
 assert.equal(f.visual.animations.length,1);const a=f.visual.animations[0];
 const paintedHeight=frame=>parseFloat(f.visual.style.height)-parseFloat(frame.clipPath.split(' ')[2]);
 assert.deepEqual(Object.keys(a.frames[0]).sort(),['clipPath','easing','offset']);
 assert.equal(paintedHeight(a.frames[0]),33);
 assert.equal(paintedHeight(a.frames.at(-1)),360);
 assert.ok(a.frames.some(frame=>paintedHeight(frame)>360)&&parseFloat(f.surface.style.height)<=367);
 a.onfinish();assert.deepEqual(f.sizes.at(-1),[360,true]);
 f.motion.to(33,{open:false,duration:200});
 assert.ok(f.sizes.at(-1)[0]>=360);
 const close=f.visual.animations[1];close.onfinish();
 assert.equal(paintedHeight(close.frames.at(-1)),33);assert.deepEqual(f.sizes.at(-1),[33,false]);
 assert.ok(f.sizes.length<=5);
});
test('reopening cancels a close and a stale completion cannot collapse the reopened panel',()=>{
 const f=fixture();f.motion.to(360,{open:true,duration:0});f.motion.to(33,{open:false,duration:200});
 const closing=f.visual.animations[0];f.visual.style.clipPath='inset(0px 0px 120px round 0px 0px 14px 14px)';
 f.motion.to(360,{open:true,duration:260});const reopening=f.visual.animations[1];
 assert.ok(closing.cancelled);
 const paintedHeight=parseFloat(f.visual.style.height)-parseFloat(reopening.frames[0].clipPath.split(' ')[2]);
 assert.equal(paintedHeight,240,'a reversal preserves the painted bottom even when the new spring needs extra canvas');
 const prior=f.sizes.length;closing.onfinish();assert.equal(f.sizes.length,prior);
 reopening.onfinish();assert.deepEqual(f.sizes.at(-1),[360,true]);
});
test('reduced motion and keyboard changes settle immediately without animations',()=>{
 const f=fixture();f.motion.to(33,{open:false,duration:0});f.motion.to(360,{open:true,duration:0});
 assert.equal(f.visual.animations.length,0);assert.equal(f.surface.style.height,'360px');
});
test('open, close and interruptions always keep a 400px notch and never move rail controls sideways',()=>{
 const f=fixture(),sizes=[];
 f.surface.querySelector=()=>{throw new Error('Rail controls must stay in normal layout');};
 const m=createNotchMotion(f.surface,f.visual,(h,open,w)=>sizes.push({h,open,w}),()=>{},()=>({clipPath:f.visual.style.clipPath}));
 m.to(33,{open:false,duration:0});m.to(240,{open:true,duration:280});f.visual.animations[0].onfinish();
 m.to(33,{open:false,duration:240});f.visual.animations[1].onfinish();
 assert.ok(sizes.every(s=>s.w===400));
 for(const a of f.visual.animations)for(const frame of a.frames)assert.match(frame.clipPath,/^inset\(0px 0px [\d.]+px 0px/);
});

test('closing keeps its final painted clip instead of resetting the canvas at the finish boundary',()=>{
 const f=fixture();f.motion.to(360,{open:true,duration:0});f.motion.to(33,{open:false,duration:240});
 const a=f.visual.animations[0],end=a.frames.at(-1).clipPath;a.onfinish();
 assert.equal(f.visual.style.clipPath,end);assert.equal(f.visual.style.height,'360px');
 f.motion.to(33,{open:false,duration:240});assert.equal(f.visual.animations.length,1);
 f.motion.to(240,{open:true,duration:280});assert.equal(f.visual.animations[1].frames[0].clipPath,end);
});

test('planner width expands through a symmetric clip without scaling content',()=>{
 const f=fixture(),sizes=[];
 const m=createNotchMotion(f.surface,f.visual,(h,open,w)=>sizes.push({h,open,w}),()=>{},()=>({clipPath:f.visual.style.clipPath}));
 m.to(300,{open:true,duration:0,width:400});
 m.to(600,{open:true,duration:280,width:740});
 const a=f.visual.animations.at(-1);
 assert.ok(a);assert.match(a.frames[0].clipPath,/inset\(0px 170px 300px 170px/);
 assert.match(a.frames[1].clipPath,/inset\(0px 0px 0px 0px/);
 assert.equal(f.visual.style.width,'740px');
 assert.deepEqual(Object.keys(a.frames[0]),['clipPath']);
 assert.equal(sizes.at(-1).w,740);
 a.onfinish();assert.equal(sizes.at(-1).w,740);
});

test('width collapse reserves the old window until its edges have contracted',()=>{
 const f=fixture(),sizes=[];
 const m=createNotchMotion(f.surface,f.visual,(h,open,w)=>sizes.push(w),()=>{},()=>({clipPath:f.visual.style.clipPath}));
 m.to(600,{open:true,duration:0,width:740});m.to(300,{open:true,duration:280,width:400});
 const a=f.visual.animations.at(-1);
 assert.equal(sizes.at(-1),740);
 assert.match(a.frames[1].clipPath,/inset\(0px 170px 300px 170px/);
 a.onfinish();assert.equal(sizes.at(-1),400);
 assert.equal(f.visual.style.width,'740px');assert.equal(f.visual.style.left,'-170px');
});

test('width reversal continues from the currently painted edges and ignores stale completion',()=>{
 const f=fixture(),sizes=[];
 const m=createNotchMotion(f.surface,f.visual,(h,open,w)=>sizes.push(w),()=>{},()=>({clipPath:f.visual.style.clipPath}));
 m.to(300,{open:true,duration:0,width:400});m.to(600,{open:true,duration:280,width:740});
 const opening=f.visual.animations.at(-1);f.visual.style.clipPath='inset(0px 70px 100px 70px round 0px 0px 14px 14px)';
 m.to(300,{open:true,duration:280,width:400});const closing=f.visual.animations.at(-1);
 assert.ok(opening.cancelled);assert.match(closing.frames[0].clipPath,/inset\(0px 70px 100px 70px/);
 assert.equal(sizes.at(-1),740,'the host stays still while the visible width reverses from 600');
 opening.onfinish();assert.equal(sizes.at(-1),740);
 closing.onfinish();assert.equal(sizes.at(-1),400);
});

test('equal-height width changes still animate and reduced motion settles both dimensions',()=>{
 const f=fixture(),layout={style:{}};
 const m=createNotchMotion(f.surface,f.visual,()=>{},()=>{},()=>({clipPath:f.visual.style.clipPath}),layout);
 m.to(300,{open:true,duration:0,width:400});m.to(300,{open:true,duration:280,width:740});
 assert.equal(f.visual.animations.length,1);assert.equal(layout.style.width,'740px');assert.equal(layout.style.marginInline,'auto');
 m.to(300,{open:true,duration:0,width:400});
 assert.equal(f.visual.animations.length,1);assert.ok(f.visual.animations[0].cancelled);
 assert.match(f.visual.style.clipPath,/inset\(0px 170px 0px 170px/);assert.equal(layout.style.width,'400px');
});

test('layout refinements during one planner expansion retain its original completion deadline',()=>{
 const f=fixture();let stamp=0;
 const m=createNotchMotion(f.surface,f.visual,()=>{},()=>{},()=>({clipPath:f.visual.style.clipPath}),undefined,()=>stamp);
 m.to(240,{open:true,duration:0,width:400,transitionKey:'tasks:compact'});
 m.to(600,{open:true,duration:280,width:730,transitionKey:'tasks:expanded'});
 assert.equal(f.visual.animations.at(-1).options.duration,280);
 stamp=90;f.visual.style.clipPath='inset(0px 45px 100px 45px round 0px 0px 14px 14px)';
 m.to(620,{open:true,duration:280,width:730,transitionKey:'tasks:expanded'});
 assert.equal(f.visual.animations.at(-1).options.duration,190);
 stamp=160;f.visual.style.clipPath='inset(0px 20px 45px 20px round 0px 0px 14px 14px)';
 m.to(630,{open:true,duration:280,width:730,transitionKey:'tasks:expanded'});
 assert.equal(f.visual.animations.at(-1).options.duration,120);
});

test('shoulders, rail controls and side pods follow the painted edge through toggles, planner expansion and reversal',()=>{
 const f=fixture(),tracked=[];
 const nodes=new Map(['.notch-corner-left','.notch-corner-right','.rail-leading','.rail-menu','.notch-side-tasks','.notch-side-timer'].map(selector=>[selector,{
  animate(frames,options){tracked.push({selector,frames,options});return {cancel(){}};}
 }]));
 f.surface.querySelectorAll=selectors=>selectors.split(',').map(s=>nodes.get(s.trim())).filter(Boolean);
 const geometry=[];
 const m=createNotchMotion(f.surface,f.visual,()=>{},()=>{},()=>({clipPath:f.visual.style.clipPath}),undefined,()=>0,frame=>{
  geometry.push(frame);notch.animateNotchSides(f.surface,frame);
 });
 m.to(28,{open:false,duration:0,width:310});m.to(500,{open:true,duration:380,width:400});
 function checkSides(){
  const frame=geometry.at(-1),motions=tracked.slice(-6),clip=f.visual.animations.at(-1);
  assert.equal(motions.length,6);
  for(const {selector,frames,options} of motions){
   const side=['.notch-corner-left','.rail-leading','.notch-side-tasks'].includes(selector)?-1:1;
   assert.equal(options.duration,clip.options.duration);assert.equal(options.easing,clip.options.easing);
   frames.forEach(({translate,easing,offset},index)=>{
    const renderedWidth=parseFloat(f.visual.style.width)-2*parseFloat(clip.frames[index].clipPath.split(' ')[1]);
    assert.ok(Math.abs(parseFloat(translate)-side*(renderedWidth-frame.width)/2)<.01,selector);
    assert.equal(easing,clip.frames[index].easing);assert.equal(offset,clip.frames[index].offset);
   });
  }
 }
 checkSides();
 f.visual.style.clipPath='inset(0px 17px 110px 17px round 0px 0px 16px 16px)';
 m.to(550,{open:true,duration:280,width:740});checkSides();
 f.visual.style.clipPath='inset(0px 110px 50px 110px round 0px 0px 16px 16px)';
 m.to(28,{open:false,duration:260,width:310});checkSides();
});

test('a short view opened after a tall view reserves only the height it will paint',()=>{
 const f=fixture();f.motion.to(700,{open:true,duration:0});f.motion.to(28,{open:false,duration:260});f.visual.animations.at(-1).onfinish();
 f.motion.to(250,{open:true,duration:380});
 assert.ok(f.sizes.at(-1)[0]>=250&&f.sizes.at(-1)[0]<=257);
});

test('an explicit new view starts its own transition while observer retargets do not',()=>{
 const f=fixture();let stamp=0;
 const m=createNotchMotion(f.surface,f.visual,()=>{},()=>{},()=>({clipPath:f.visual.style.clipPath}),undefined,()=>stamp);
 m.to(173,{open:true,duration:0,width:400,transitionKey:'menu'});
 m.to(345,{open:true,duration:280,width:400,transitionKey:'tasks'});
 stamp=100;f.visual.style.clipPath='inset(0px 0px 50px 0px round 0px 0px 14px 14px)';
 m.to(410,{open:true,duration:280,width:400,transitionKey:'focus'});
 assert.equal(f.visual.animations.at(-1).options.duration,280);
 stamp=150;m.to(420,{open:true,duration:280,width:400,transitionKey:'focus'});
 assert.equal(f.visual.animations.at(-1).options.duration,230);
});


test('resting width fits just the panda and menu while keeping both outside the physical camera',()=>{
 assert.equal(typeof notch.restingNotchWidth,'function');
 const width=notch.restingNotchWidth(180,false);
 assert.ok(width<=260,'idle width does not reserve removed progress space');assert.ok((width-180-24)/2>=24,'each wing keeps a full control hit target');
 assert.ok((notch.restingNotchWidth(240,false)-240-24)/2>=24,'larger physical cameras keep the same control clearance');
 assert.ok((notch.restingNotchWidth(180,true)-180-24)/2>=74,'a running countdown stays outside the camera');
 assert.equal(notch.restingNotchWidth(undefined,false),width);
});

test('a compact task count and menu fit together outside either physical camera size',()=>{
 for(const camera of [180,240]){
  const count='0/10',width=notch.restingNotchWidth(camera,false,count);
  const usableWing=(width-camera-24)/2;
  assert.equal(width,camera+156);
  assert.ok(usableWing>=24+6+count.length*7+8,'menu, gap and padded count stay outside the camera');
 }
});

test('task counts preserve timer clearance and larger totals grow both wings safely',()=>{
 assert.equal(notch.restingNotchWidth(180,true,'0/10'),notch.restingNotchWidth(180,true));
 const count='5000/5000',idle=notch.restingNotchWidth(180,false,count),running=notch.restingNotchWidth(180,true,count);
 assert.equal(idle,406);
 assert.equal(running,idle);
 assert.ok((running-180-24)/2>=Math.max(74,24+6+count.length*7+8));
 assert.equal(notch.restingNotchWidth(undefined,false,'0/10'),336);
 assert.equal(notch.restingNotchWidth(180,false,''),252);
});
