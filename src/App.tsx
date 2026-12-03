import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AnimatePresence,motion,MotionConfig} from 'motion/react';
import {Plus,ArrowUpRight,ArrowUp,ArrowDown,ChevronDown,Check,Clock3,CalendarDays,ListTodo,Timer,Settings,Pin,Play,Pause,RotateCcw,X,Trash2,Moon,Sun,ArrowLeft,Download,Upload,Volume2,VolumeX,Leaf,Sparkles,Pencil,GripVertical,Menu,Bell,NotebookPen} from 'lucide-react';
import {Button} from './arc/button/button';
import {Input} from './arc/input/input';
import SegmentedControl from './arc/segmented-control/segmented-control';
import {Checkbox} from './arc/checkbox/checkbox';
import {ResizeCorners} from './components/ResizeCorners';
import {WorkspaceAction} from './components/WorkspaceAction';
import {PullToDetach} from './components/PullToDetach';
import {ClosedTaskCount} from './components/ClosedTaskCount';
import {NotchSideStatus, notchSideReserve} from './components/NotchSideStatus';
import {TaskPlanner} from './components/TaskPlanner';
import {MonthTaskProgress,TodoPeriodSwitch,type TodoPeriod} from './components/MonthTaskProgress';
import {TaskPriority} from './components/TaskPriority';
import {InlineTaskName} from './components/InlineTaskName';
import {Tracker} from './components/Tracker';
import {TaskCompletionCelebration} from './components/TaskCompletionCelebration';
import {finishesVisibleTasks,taskCelebrationMs} from './task-completion.mjs';
import {renameTaskWithCalendar} from './task-rename.mjs';
import {MenuHome} from './components/MenuHome';
import {campaignEntry,campaignProgress,campaignSetEvidence,validateCampaignBrief} from './campaign.mjs';
import {taskSchedule} from './task-schedule.mjs';
import {navigationOptions} from './navigation';
import {writeCalendar,isCalendarWritePending} from './calendar-write';
import {deleteTaskWithCalendar} from './task-calendar-actions.mjs';
import {unlinkCalendarTaskTime} from './task-calendar-unlink.mjs';
import {createTaskFromCalendar} from './calendar-task-create.mjs';
import {Pins} from './components/Pins';
import {IdeasCanvas} from './components/IdeasCanvas';
import {ProjectIdeas,type ProjectIdea,type ProjectIdeasSession} from './components/ProjectIdeas';
import {saveProjectIdea} from './project-ideas.mjs';
import {FocusTimer} from './components/FocusTimer';
import {CalendarNotice} from './components/CalendarNotice';
import {Panda,PandaBanner} from './components/Panda';
import {initialState,reduce,advance,remaining,restore,durations,validateState,visibleTasks,taskProgress,shouldPlayReminder,reminderDisplayMs,resumeView,openingView} from './model.mjs';
import {host,native} from './bridge';
import {playPandaSound} from './sounds';
import {useNotchMotion} from './useNotchMotion';
import {notchMotion,restingNotchWidth} from './notch-motion.mjs';
import {createPlannerMotion} from './planner-motion.mjs';
import {plannerCompactHeight} from './planner-layout.mjs';
const clock=(ms:number,timeZone?:string)=>new Date(ms).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',hour12:true,...(timeZone?{timeZone}:{})});
const openCalendar=()=>{if(native)host('openNotionCalendar');else window.open('https://calendar.notion.so','_blank','noopener,noreferrer');};
const fmt=(s:number)=>`${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;
const dateInput=(n:number)=>{const d=new Date(n);return new Date(n-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
function load(){try{const x=window.__PANDA_SAVED__??JSON.parse(localStorage.getItem('panda-state')||'null');return x?restore(x):initialState();}catch{window.__PANDA_CONFIG__={...window.__PANDA_CONFIG__,storageWarning:'Your saved data could not be read. A backup is preserved; export this session before closing.'};return initialState();}}
type Presentation = 'notch' | 'dragging' | 'dropped' | 'window';

export default function App(){
 const [s,setS]=useState(load),[now,setNow]=useState(Date.now()),[open,setOpen]=useState(!native),[closing,setClosing]=useState(false),[addingTodo,setAddingTodo]=useState(false),[tab,setTab]=useState(()=>openingView(s,Date.now())),[section,setSection]=useState('today'),[edit,setEdit]=useState<any>(null),[toast,setToast]=useState<any>(null),[celebrate,setCelebrate]=useState(false),[config,setConfig]=useState(window.__PANDA_CONFIG__||{availableHeight:window.innerHeight-20}),[storageError,setStorageError]=useState(window.__PANDA_CONFIG__?.storageWarning||''),[drag,setDrag]=useState<string|null>(null),[peek,setPeek]=useState(false),[petLine,setPetLine]=useState(''),[calendarInfo,setCalendarInfo]=useState<any>({status:'notConnected',calendars:[]});
 const [planning,setPlanning]=useState(false),[planningLayout,setPlanningLayout]=useState(false),[planningContracting,setPlanningContracting]=useState(false),[plannerGeometry,setPlannerGeometry]=useState<{width:number;workspaceHeight:number;taskViewportHeight:number}|null>(null),[music,setMusic]=useState<any>(null),[showNavigation,setShowNavigation]=useState(()=>openingView(s,Date.now())!=='today');
 const [presentation,setPresentation]=useState<Presentation>('notch');
 const presentationRef=useRef<Presentation>('notch');
 const present=(next:Presentation)=>{presentationRef.current=next;setPresentation(next);};
 const workspaceOpen=presentation==='window'||presentation==='dropped';
 const [pullActive,setPullActive]=useState(false);
 const canPullToWindow=(open||closing)&&!workspaceOpen&&native&&config.workspaceSupported===true;
 const openWorkspace=()=>host('openWorkspace');
 const projectIdeasSession=useRef<ProjectIdeasSession>({selectedId:null,draft:null,previousSelection:null});
 useEffect(()=>host('musicEnabled',{enabled:s.settings.musicEnabled===true}),[s.settings.musicEnabled]);
 const [campaignBriefError,setCampaignBriefError]=useState(''),[campaignProgressError,setCampaignProgressError]=useState('');
 const [manualHeightView,setManualHeightView]=useState<string|null>(null),[renamingTask,setRenamingTask]=useState<string|null>(null);
 const [completionPulse,setCompletionPulse]=useState(0),completionTimer=useRef<ReturnType<typeof setTimeout>|null>(null),completionCount=useRef(0);
 const cancelTaskCelebration=()=>{clearTimeout(completionTimer.current);completionTimer.current=null;setCompletionPulse(0);};
 const [todoPeriod,setTodoPeriod]=useState<TodoPeriod>('today'),pendingTodoPeriod=useRef<TodoPeriod|null>(null);
 const contentView=tab==='tasks'?`tasks-${todoPeriod}`:tab;
 const selectView=(target:string)=>{cancelTaskCelebration();if(target!=='tasks')resetPlanner();setManualHeightView(null);setRenamingTask(null);setTab(target);dispatch({type:'view',view:target});};
 const pendingTaskScroll=useRef<number|null>(null),pendingCompactScroll=useRef<number|null>(null);
 const compactPaintHeight=useRef<number|null>(null);
 const planningRef=useRef(false),contractionRef=useRef(false),plannerMotion=useRef<ReturnType<typeof createPlannerMotion>|null>(null);planningRef.current=planning;
 if(!plannerMotion.current)plannerMotion.current=createPlannerMotion();
 const finishPlannerContraction=()=>{if(!contractionRef.current)return;contractionRef.current=false;setPlanningContracting(false);setPlanningLayout(false);if(pendingTodoPeriod.current){pendingCompactScroll.current=null;setTodoPeriod(pendingTodoPeriod.current);pendingTodoPeriod.current=null;}};
 const resetPlanner=()=>{plannerMotion.current?.finish(surface.current);planningRef.current=false;contractionRef.current=false;pendingTodoPeriod.current=null;pendingTaskScroll.current=null;pendingCompactScroll.current=null;setPlanning(false);setPlanningLayout(false);setPlanningContracting(false);};
 const setPlannerExpanded=(expanded:boolean)=>{
  if(planningRef.current===expanded)return;
  if(surface.current&&presentationRef.current==='notch')plannerMotion.current?.capture(surface.current);
  compactPaintHeight.current=null;
  planningRef.current=expanded;
  if(expanded){pendingTaskScroll.current=contractionRef.current?(layout.current?.querySelector<HTMLElement>('.task-list')?.scrollTop||0):(view.current?.scrollTop||0);pendingCompactScroll.current=null;pendingTodoPeriod.current=null;contractionRef.current=false;setPlanningContracting(false);setPlanningLayout(true);setPlanning(true);return;}
  const workspace=layout.current?.querySelector<HTMLElement>('.task-workspace'),list=workspace?.querySelector<HTMLElement>('.task-list');
  pendingCompactScroll.current=list?.scrollTop||0;
  setPlannerGeometry({width:surface.current?.offsetWidth||400,workspaceHeight:workspace?.offsetHeight||487,taskViewportHeight:list?.clientHeight||0});
  contractionRef.current=true;setPlanningContracting(true);setPlanning(false);
  if(presentationRef.current!=='notch')finishPlannerContraction();
 };
 const changeTodoPeriod=(period:TodoPeriod)=>{setManualHeightView(null);setRenamingTask(null);if(period==='month'&&(planningRef.current||contractionRef.current)){pendingTodoPeriod.current=period;setPlannerExpanded(false);return;}pendingTodoPeriod.current=null;setTodoPeriod(period);};
 const petTimer=useRef<any>(null),petIndex=useRef(0);
 const openRef=useRef(open);openRef.current=open;
 const visual=useRef<HTMLDivElement>(null),layout=useRef<HTMLDivElement>(null),view=useRef<HTMLDivElement>(null),panelBody=useRef<HTMLDivElement>(null),bodyAnimation=useRef<Animation|null>(null),toastPosition=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{if(planningLayout&&pendingTaskScroll.current!==null){const list=layout.current?.querySelector<HTMLElement>('.task-list');if(list)list.scrollTop=pendingTaskScroll.current;pendingTaskScroll.current=null;if(view.current)view.current.scrollTop=0;}else if(!planningLayout&&pendingCompactScroll.current!==null){if(view.current)view.current.scrollTop=pendingCompactScroll.current;pendingCompactScroll.current=null;}},[planningLayout]);
 const stateRef=useRef(s),input=useRef<HTMLInputElement>(null),surface=useRef<HTMLDivElement>(null),hoverTimer=useRef<any>(null),toastTimer=useRef<any>(null),celebrateTimer=useRef<any>(null);
 stateRef.current=s;
 const taskRestoreWaiters=useRef(new Map<string,{resolve:()=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>()),deletingTasks=useRef(new Set<string>());
 useEffect(()=>()=>{for(const waiter of taskRestoreWaiters.current.values()){clearTimeout(waiter.timer);waiter.reject(new Error('Panda closed before calendar restoration finished.'));}taskRestoreWaiters.current.clear();clearTimeout(toastTimer.current);},[]);
 const dispatch=(a:any)=>setS((old:any)=>reduce(old,a));
 const notify=(text:string,undo?:()=>void)=>{clearTimeout(toastTimer.current);setToast({text,undo});toastTimer.current=setTimeout(()=>setToast(null),undo?4000:2200);};
 const calendarUndo=(id:string,undo:()=>Promise<void>)=>{
  if(isCalendarWritePending(id)){notify('Calendar is saving this task. Try Undo again.',()=>calendarUndo(id,undo));return;}
  void undo().catch((error:any)=>notify(error.message));
 };
 const sayHi=()=>{if(s.settings.mascotSounds)playPandaSound(petIndex.current%2?'tap2':'tap');clearTimeout(celebrateTimer.current);setCelebrate(true);celebrateTimer.current=setTimeout(()=>setCelebrate(false),1400);if(!open){const lines=['Hey, you. You’ve got this.','Study time? I’m right here.','Ouch! Those are my cheeks.','Stop pinching me!','Okay, that’s enough. Go focus ♡','Fine. One more boop.'];setPetLine(lines[petIndex.current++%lines.length]);clearTimeout(petTimer.current);petTimer.current=setTimeout(()=>setPetLine(''),3200);}};
 useEffect(()=>()=>{clearTimeout(petTimer.current);clearTimeout(celebrateTimer.current);clearTimeout(completionTimer.current);},[]);
 // Inputs match :focus-visible even after pointer clicks in WebKit. Track navigation intent explicitly.
 useEffect(()=>{const root=document.documentElement;root.dataset.inputModality='pointer';const pointer=()=>{root.dataset.inputModality='pointer';};const keyboard=(e:KeyboardEvent)=>{if(['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key)||(e.ctrlKey&&e.altKey&&e.code==='Space')||((e.metaKey||e.ctrlKey)&&e.key==='n'))root.dataset.inputModality='keyboard';};document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',keyboard,true);return()=>{document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',keyboard,true);};},[]);
 const expand=(target?:string)=>{if(presentationRef.current!=='notch'&&target===undefined){host('focus');return;}const view=openingView(stateRef.current,Date.now(),target);clearTimeout(petTimer.current);setPetLine('');setClosing(false);openRef.current=true;setOpen(true);setPeek(false);selectView(view);setShowNavigation(view!=='today');host('focus');};
 const close=()=>{if(presentationRef.current!=='notch')return;cancelTaskCelebration();clearTimeout(petTimer.current);setPetLine('');if(!openRef.current){if(stateRef.current.alert)dispatch({type:'dismissAlert'});return;}openRef.current=false;setOpen(false);setClosing(true);setPeek(false);if(stateRef.current.alert)dispatch({type:'dismissAlert'});host('collapse');};
 const openTodayTasks=()=>{pendingTodoPeriod.current=null;setTodoPeriod('today');expand('tasks');};
 const navigate=(target:string)=>{selectView(target);setEdit(null);setShowNavigation(true);};
 const capture=()=>{document.documentElement.dataset.inputModality='keyboard';pendingTodoPeriod.current=null;setTodoPeriod('today');setAddingTodo(true);setEdit(null);setSection('today');expand('tasks');setTimeout(()=>input.current?.focus(),120);};
 useEffect(()=>{window.pandaNative=(type,payload)=>{
  if(type==='pinsAdded'){dispatch({type:'addPins',pins:payload});expand('pins');}if(type==='pinMessage')notify(payload);
  if(type==='tick'){setNow(payload);setS((x:any)=>advance(x,payload));}
  if(type==='campaignBrief'){try{const brief=validateCampaignBrief(payload,Date.now());dispatch({type:'campaignBrief',brief});setCampaignBriefError('');}catch(error:any){setCampaignBriefError(error.message);}}
  if(type==='campaignBridgeStatus'){const failed=!['ready','saved','missing'].includes(payload?.status);if(payload?.operation==='progress')setCampaignProgressError(failed?'Progress could not be shared with your coach. Saved tasks remain here.':'');else if(failed)setCampaignBriefError('Guidance could not be read. Your saved routine is unchanged.');else if(payload?.status==='missing')setCampaignBriefError('');}
  if(type==='tearOffTracking'){
   if(payload===true){
    present('dragging');
    window.dispatchEvent(new Event('panda-tear-off-tracking'));
   }else if(presentationRef.current==='dragging'){
    present('notch');
    window.dispatchEvent(new Event('panda-tear-off-cancelled'));
   }
  }
  if(type==='workspace'){
   const active=payload?.active===true,show=active||payload?.expand!==false;
   present(active?(payload?.tearOff?'dropped':'window'):'notch');
   openRef.current=show;
   clearTimeout(petTimer.current);
   setPetLine('');
   setClosing(false);
   setPeek(false);
   setOpen(show);
   finishPlannerContraction();
  }
  if(type==='toggleMenu'){openRef.current?close():expand();}if(type==='open')expand();if(type==='quickAdd')capture();if(type==='close')close();
  if(type==='sleep'||type==='wake'||type==='checkpoint')dispatch({type});
  if(type==='calendarWriteResult'){if(!payload.error){if(payload.removed)dispatch({type:'taskCalendarUnlinked',id:payload.taskId});else if(payload.event){const e=payload.event;dispatch({type:'taskCalendarLinked',id:payload.taskId,link:{eventId:e.eventId,calendarId:e.calendarId,start:e.start,end:e.end,missing:false}});dispatch({type:'edit',id:payload.taskId,title:e.title});}}window.dispatchEvent(new CustomEvent('panda-calendar-result',{detail:payload}));}
  if(type==='nowPlaying')setMusic(payload);if(type==='musicStatus')notify(payload);
  if(type==='calendarLinks')dispatch({type:'calendarLinks',links:payload});
  if(type==='calendarInfo')setCalendarInfo(payload);
  if(type==='calendarSnapshot')dispatch({type:'calendarSnapshot',events:payload});
  if(type==='config')setConfig(payload);if(type==='error')setStorageError(payload);
  if(type==='import'){try{setS(restore(payload));notify('Backup imported. Welcome back.');}catch(e:any){notify(e.message);}}
  if(type==='exported')notify('Backup saved.');if(type==='saved')setStorageError('');
  if(type==='quiet')dispatch({type:'settings',patch:{quiet:!stateRef.current.settings.quiet}});
  if(type==='preview')dispatch({type:'nudge'});
 };host('ready');const interval=native?null:setInterval(()=>{const n=Date.now();setNow(n);setS((x:any)=>advance(x,n));},1000);return()=>{if(interval)clearInterval(interval);delete window.pandaNative;};},[]);
 useLayoutEffect(()=>{
  const frame=surface.current;
  if(!native||!frame)return;
  const controls=[
   {button:frame.querySelector('.menu-toggle'),message:'menuBounds'},
   {button:frame.querySelector('.clipper-toggle'),message:'clipperBounds'},
  ];
  const previous=new Map<string,DOMRectReadOnly>();
  let request=0;
  // AppKit routes clicks at the top of the screen. Transforms move those targets
  // without firing ResizeObserver, so follow the painted positions during motion.
  const report=()=>{
   cancelAnimationFrame(request);
   for(const {button,message} of controls){
    const bounds=button?.getBoundingClientRect()??new DOMRectReadOnly();
    const last=previous.get(message);
    if(last&&bounds.x===last.x&&bounds.y===last.y&&bounds.width===last.width&&bounds.height===last.height)continue;
    previous.set(message,bounds);
    host(message,{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height});
   }
   if(frame.hasAttribute('data-moving')&&frame.dataset.tearOffFootprint!=='held')request=requestAnimationFrame(report);
  };
  const resize=new ResizeObserver(report);
  resize.observe(document.documentElement);
  for(const {button} of controls)if(button)resize.observe(button);
  const motion=new MutationObserver(report);
  motion.observe(frame,{attributes:true,attributeFilter:['data-moving','data-tear-off-footprint']});
  report();
  return()=>{motion.disconnect();resize.disconnect();cancelAnimationFrame(request);};
 },[]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(openRef.current&&presentationRef.current==='notch'&&!layout.current?.contains(e.target as Node)&&!toastPosition.current?.contains(e.target as Node))close();};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[]);
 useEffect(()=>{if(!closing||open)return;const timeout=setTimeout(()=>{setClosing(false);setEdit(null);},notchMotion.close+100);return()=>clearTimeout(timeout);},[closing,open]);
 useEffect(()=>{try{if(native)host('save',{state:s});else localStorage.setItem('panda-state',JSON.stringify(s));for(const [id,waiter] of taskRestoreWaiters.current){if(s.tasks.some((task:any)=>task.id===id)){clearTimeout(waiter.timer);taskRestoreWaiters.current.delete(id);waiter.resolve();}}}catch{setStorageError('Could not save. Export a backup before closing.');}},[s]);
 // Native messages are ordered: the state save above completes before this projection is accepted.
 useEffect(()=>{if(native)host('campaignProgress',{progress:campaignProgress(s,Date.now())});},[s]);
 useEffect(()=>{if(!native)return;const interval=setInterval(()=>host('campaignProgress',{progress:campaignProgress(stateRef.current,Date.now())}),15000);return()=>clearInterval(interval);},[]);
 useEffect(()=>{if(open&&tab==='today'&&campaignEntry(s,now).showHome)dispatch({type:'campaignHomeSeen'});},[open,tab,now,s.campaign?.home_seen_day]);
 useEffect(()=>{document.documentElement.dataset.reduced=String(s.settings.reducedMotion);},[s.settings.reducedMotion]);
 const heardCompletion=useRef(s.timer.completedAt);
 useEffect(()=>{if(s.timer.completedAt===heardCompletion.current)return;heardCompletion.current=s.timer.completedAt;if(s.timer.completedAt&&s.settings.sound)playPandaSound('timer');},[s.timer.completedAt,s.settings.sound]);
 useEffect(()=>{if(shouldPlayReminder(s,s.alert))playPandaSound('reminder');},[s.alert?.id]);
 useEffect(()=>{if(!s.alert||!['wellness','event'].includes(s.alert.kind))return;const id=s.alert.id;const timeout=setTimeout(()=>dispatch({type:'dismissAlert',id}),Math.max(0,(s.alert.kind==='wellness'?reminderDisplayMs(s):3000)-(Date.now()-s.alert.at)));return()=>clearTimeout(timeout);},[s.alert?.id]);
 useEffect(()=>{const fn=(e:KeyboardEvent)=>{if(e.key==='Escape'&&(presentationRef.current==='notch'||edit||tab==='settings')){e.preventDefault();if(edit)setEdit(null);else if(tab==='settings')selectView(resumeView(stateRef.current));else close();}if((e.metaKey||e.ctrlKey)&&e.key==='n'){e.preventDefault();capture();}};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn);},[edit,tab]);
 const mascotName=s.settings.mascotName?.trim()||'Bubu';
 const calendarAlert=s.alert&&['event','task'].includes(s.alert.kind)?s.alert:null;
 const inlineAlert=calendarAlert?null:s.alert;
 const expanded=open||closing||!!inlineAlert||!!petLine;
 const openPanelWidth=Math.min(planning&&tab==='tasks'&&(open||closing)?(s.settings.notchSize?.width||400)*2:s.settings.notchSize?.width||400,screen.availWidth-60);
 const todayProgress=taskProgress(s,now),closedTaskLabel=todayProgress.total?`${todayProgress.done}/${todayProgress.total}`:'';
 const panelWidth=open||inlineAlert||petLine?openPanelWidth:Math.min(restingNotchWidth(config.notchWidth,s.timer.running,closedTaskLabel),screen.availWidth-60);
 // Keep the notch centered even when only one of its two side indicators is in use.
 const showSideStatus=native&&(open||closing)&&!workspaceOpen&&(todayProgress.total>0||s.timer.running)
  &&openPanelWidth+28+notchSideReserve<=screen.availWidth-16;
 const next=s.events.filter((e:any)=>e.end>now).sort((a:any,b:any)=>a.start-b.start)[0],seconds=remaining(s.timer,now);
 const measureCompactPlanner=useCallback(()=>{
  if(compactPaintHeight.current!==null)return compactPaintHeight.current;
  const panel=layout.current,workspace=panel?.querySelector<HTMLElement>('.task-workspace'),heading=workspace?.querySelector<HTMLElement>('.todo-heading-row'),list=workspace?.querySelector<HTMLElement>('.task-list');
  if(!panel||!workspace||!heading||!list)return panel?.offsetHeight||0;
  const shell=panel.closest<HTMLElement>('.app-shell'),availableHeight=parseFloat(getComputedStyle(panel).getPropertyValue('--screen-height'));
  return compactPaintHeight.current=plannerCompactHeight({panelHeight:panel.offsetHeight,workspaceHeight:workspace.offsetHeight,headingHeight:heading.offsetHeight,headingGap:parseFloat(getComputedStyle(heading).marginBottom),listHeight:list.scrollHeight,minimumListHeight:parseFloat(getComputedStyle(workspace).getPropertyValue('--task-list-min-height')),availableHeight,manualHeight:shell?.dataset.manualHeight==='true'?panel.offsetHeight:undefined});
 },[]);
 // Cancel old effects only after the target CSS layout exists, before measuring it.
 useLayoutEffect(()=>{plannerMotion.current?.prepare();},[planning,planningLayout,planningContracting]);
 useNotchMotion(surface,visual,layout,open,closing,s.settings.reducedMotion,()=>{finishPlannerContraction();if(!openRef.current){setClosing(false);setEdit(null);}},{width:panelWidth,view:contentView,navigation:showNavigation,suspended:workspaceOpen,sideReserve:showSideStatus?notchSideReserve:0,pullReserve:canPullToWindow&&pullActive?112:0,pullClearance:canPullToWindow?72:0,toast:!!calendarAlert||!!toast&&open,availableHeight:config.availableHeight||800,measureHeight:planningContracting&&tab==='tasks'&&todoPeriod==='today'?measureCompactPlanner:undefined},toastPosition);
 // Start from the previous painted positions in either direction, including reversals.
 useLayoutEffect(()=>{
  const node=surface.current;if(!node)return;
  if(!planningLayout||workspaceOpen){plannerMotion.current?.finish(node);return;}
  plannerMotion.current?.play(node,{expanded:planning,duration:notchMotion.open,easing:notchMotion.ease,reduced:s.settings.reducedMotion||matchMedia('(prefers-reduced-motion: reduce)').matches});
 },[planning,planningLayout,planningContracting,s.settings.reducedMotion,workspaceOpen]);
 useEffect(()=>()=>plannerMotion.current?.dispose(),[]);
 const previousPage=useRef({view:contentView,navigation:showNavigation});
 useLayoutEffect(()=>{
  if(previousPage.current.view===contentView&&previousPage.current.navigation===showNavigation)return;
  previousPage.current={view:contentView,navigation:showNavigation};view.current?.scrollTo(0,0);
  const node=panelBody.current;if(!node)return;
  const existing=bodyAnimation.current,style=existing?getComputedStyle(node):null;
  const opacity=style?Number.parseFloat(style.opacity):0,transform=style?.transform;
  const y=transform&&transform!=='none'?new DOMMatrixReadOnly(transform).m42:3;
  existing?.cancel();bodyAnimation.current=null;
  if(s.settings.reducedMotion||matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.inputModality==='keyboard')return;
  // Tabs and page enter together while the same measured panel reveal runs.
  const animation=node.animate([{opacity,transform:`translateY(${y}px)`},{opacity:1,transform:'translateY(0px)'}],{duration:notchMotion.open,easing:notchMotion.ease});
  bodyAnimation.current=animation;animation.onfinish=()=>{if(bodyAnimation.current===animation)bodyAnimation.current=null;};
 },[contentView,showNavigation,s.settings.reducedMotion]);
 useEffect(()=>()=>bodyAnimation.current?.cancel(),[]);

 const persistTaskRecord=(task:any,index:number)=>new Promise<void>((resolve,reject)=>{
  if(stateRef.current.tasks.length>=5000||stateRef.current.tasks.some((item:any)=>item.id===task.id)){reject(new Error('This task could not be added.'));return;}
  const timer=setTimeout(()=>{taskRestoreWaiters.current.delete(task.id);reject(new Error('Your task is restored. Calendar time has not been restored yet.'));},5000);
  taskRestoreWaiters.current.set(task.id,{resolve,reject,timer});dispatch({type:'restoreTask',task,index});
 });
 const createCalendarTask=(values:any)=>createTaskFromCalendar(values,{native,writeCalendar,dispatch,persistTask:(task:any)=>persistTaskRecord(task,stateRef.current.tasks.length)});
 const remove=async(t:any)=>{
  if(deletingTasks.current.has(t.id))return {ok:false};
  const task=stateRef.current.tasks.find((item:any)=>item.id===t.id);if(!task)return {ok:false};
  deletingTasks.current.add(t.id);
  try{
   const undo=await deleteTaskWithCalendar(task,{native,writeCalendar,dispatch,index:stateRef.current.tasks.findIndex((item:any)=>item.id===task.id),restoreTask:persistTaskRecord});
   notify('Task removed',()=>calendarUndo(task.id,undo));return {ok:true};
  }catch(error:any){notify(error.message||'Could not remove the calendar event. Your task is still here.');return {ok:false};}
  finally{deletingTasks.current.delete(t.id);}
 };
 const saveIdea=(idea:Pick<ProjectIdea,'id'|'title'|'notes'|'links'|'icon'|'color'>)=>{
  const current=stateRef.current.projectIdeas??[];
  if(saveProjectIdea(current,idea,Date.now())===current)return;
  const existing=current.some((item:ProjectIdea)=>item.id===idea.id);
  dispatch({type:'saveProjectIdea',idea});
  notify(existing?'Idea updated':'Idea saved');
 };
 const deleteIdea=(id:string)=>{
  const ideas:ProjectIdea[]=stateRef.current.projectIdeas??[];
  const index=ideas.findIndex(idea=>idea.id===id);
  if(index<0)return;
  const idea=ideas[index];
  dispatch({type:'deleteProjectIdea',id});
  notify('Idea removed',()=>dispatch({type:'restoreProjectIdea',idea,index}));
 };
 const saveCampaignEvidence=(id:string,evidence:any[])=>{try{campaignSetEvidence(stateRef.current,id,evidence,Date.now());dispatch({type:'campaignEvidence',id,evidence});return true;}catch(error:any){notify(error.message);return false;}};
 const removeCalendarTime=async(t:any)=>{
  if(deletingTasks.current.has(t.id))return {ok:false};
  const task=stateRef.current.tasks.find((item:any)=>item.id===t.id);if(!taskSchedule(task))return {ok:false};
  deletingTasks.current.add(t.id);
  try{
   const undo=await unlinkCalendarTaskTime(task,{native,writeCalendar,dispatch,getTask:id=>stateRef.current.tasks.find((item:any)=>item.id===id)});
   notify('Time removed',()=>calendarUndo(task.id,undo));return {ok:true};
  }catch(error:any){notify(error.message||'Could not remove this calendar time.');return {ok:false};}
  finally{deletingTasks.current.delete(t.id);}
 };
 const complete=(t:any)=>{
  const current=stateRef.current,task=current.tasks.find((item:any)=>item.id===t.id);if(!task)return;
  const allDone=finishesVisibleTasks(current,task.id,Date.now());
  cancelTaskCelebration();dispatch({type:'toggle',id:task.id});
  if(task.done){setToast((current:any)=>current?.text==='All done for today.'?null:current);return;}
  if(current.settings.mascotSounds)playPandaSound('select');
  setCelebrate(true);clearTimeout(celebrateTimer.current);celebrateTimer.current=setTimeout(()=>setCelebrate(false),1500);
  if(allDone){setCompletionPulse(++completionCount.current);completionTimer.current=setTimeout(()=>{completionTimer.current=null;setCompletionPulse(0);},taskCelebrationMs);}
  notify(allDone?'All done for today.':'Nicely done.',()=>{
   cancelTaskCelebration();clearTimeout(celebrateTimer.current);setCelebrate(false);
   if(stateRef.current.tasks.find((item:any)=>item.id===task.id)?.done)dispatch({type:'toggle',id:task.id});
  });
 };
 const add=(e:React.FormEvent)=>{e.preventDefault();if(!s.draft.trim())return;dispatch({type:'add',title:s.draft});setCelebrate(true);clearTimeout(celebrateTimer.current);celebrateTimer.current=setTimeout(()=>setCelebrate(false),900);input.current?.focus();};
 const exportData=()=>{if(native)host('export',{state:s});else{const url=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Panda-backup.json';a.click();URL.revokeObjectURL(url);}};
 const importData=()=>{if(native)host('import');else{const el=document.createElement('input');el.type='file';el.accept='.json';el.onchange=async()=>{try{setS(restore(JSON.parse(await el.files![0].text())));notify('Backup imported');}catch(e:any){notify(e.message);}};el.click();}};
 const renameTask=(id:string,title:string)=>{const task=stateRef.current.tasks.find((item:any)=>item.id===id);return task?renameTaskWithCalendar(task,title,{native,writeCalendar,dispatch}):Promise.resolve();};
 // Keep row geometry stable while the calendar closes; only the timing's visibility changes.
 const taskMeta=(task:any)=>{const time=taskSchedule(task);return time?<span className="task-meta"><span className="task-scheduled-time" aria-hidden={planning}>({clock(time.start,time.local?'Asia/Kolkata':undefined)}–{clock(time.end,time.local?'Asia/Kolkata':undefined)})</span></span>:null;};
 const row=(t:any,node?:React.ReactNode,schedule?:React.ReactNode,connectionActive=false)=><motion.div initial={{opacity:0,y:-7}} animate={{opacity:1,y:0}} exit={{opacity:0,x:20}} transition={{type:'spring',stiffness:450,damping:32}} key={t.id} data-delete-task={t.id} data-delete-kind="task" data-linked-task={t.id} className={`task-row ${connectionActive?'is-connection-active':''} ${t.done?'done':''} ${drag===t.id?'dragging':''}`} draggable={!t.done&&renamingTask!==t.id} onClick={e=>{if((e.target as HTMLElement).closest('button,input,textarea,select,[role=checkbox]'))return;setPlannerExpanded(true);}} onDragStart={()=>setDrag(t.id)} onDragEnd={()=>setDrag(null)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag&&drag!==t.id){const ids=s.tasks.map((x:any)=>x.id).filter((id:string)=>id!==drag);ids.splice(ids.indexOf(t.id),0,drag);dispatch({type:'reorder',ids});}setDrag(null);}}>
 <Checkbox checked={t.done} onCheckedChange={()=>complete(t)} aria-label={`${t.done?'Reopen':'Complete'} ${t.title}`}/>{renamingTask===t.id?<div className="task-text"><InlineTaskName title={t.title} onSave={title=>renameTask(t.id,title)} onDone={()=>setRenamingTask(current=>current===t.id?null:current)} onError={notify}/>{taskMeta(t)}</div>:<div className="task-text" onClick={()=>setPlannerExpanded(true)}><button type="button" tabIndex={0} className="task-title" aria-keyshortcuts="Delete Backspace" onClick={()=>setPlannerExpanded(true)}>{t.title}</button>{taskMeta(t)}</div>}<div className="row-actions"><button aria-label={`Delete ${t.title}`} onClick={()=>remove(t)}><X size={13}/></button>{schedule}</div><TaskPriority priority={t.priority??'medium'} className="task-row-priority" onChange={priority=>dispatch({type:'taskPriority',id:t.id,priority})}/>{node}</motion.div>;
 return <MotionConfig reducedMotion={s.settings.reducedMotion?'always':'user'}><div data-tear-off={presentation==='dragging'||presentation==='dropped'?presentation:undefined} data-pull-enabled={canPullToWindow||undefined} data-planner-contracting={planningContracting&&tab==='tasks'&&(open||closing)?'true':undefined} data-planning={planning&&tab==='tasks'&&(open||closing)?'true':undefined} data-sized={s.settings.notchSize?'true':undefined} data-manual-height={manualHeightView===contentView?'true':undefined} data-view={tab} data-height-view={s.settings.notchSize?.heightView} className={`app-shell ${tab==='today'?'is-menu-home':''} ${native?'native':'preview'} ${workspaceOpen?'is-workspace':open||closing?'is-open':''} ${closing?'is-closing':''} ${expanded?'expanded':'collapsed'} ${celebrate?'celebrating':''} ${petLine&&!open&&!inlineAlert?'has-pet-bubble':''}`} style={{'--safe-top':`${config.safeTop>0?config.safeTop:28}px`,'--panel-width':`${panelWidth}px`,'--open-panel-width':`${openPanelWidth}px`,'--planner-layout-width':`${plannerGeometry?.width||panelWidth}px`,'--planner-workspace-height':`${plannerGeometry?.workspaceHeight||487}px`,'--planner-task-viewport-height':`${plannerGeometry?.taskViewportHeight||0}px`,'--task-column-width':`${Math.min(s.settings.notchSize?.width||400,screen.availWidth-60)-36}px`,'--user-height':`${s.settings.notchSize?.height||360}px`,'--open-height':tab==='today'&&!inlineAlert?(next?'230px':'240px'):'360px','--screen-height':`${config.availableHeight||800}px`,'--alert-height':inlineAlert?(inlineAlert.kind==='wellness'?'165px':'64px'):'0px'} as React.CSSProperties}>
 <div className="notch-surface" ref={surface}>
 {showSideStatus&&<NotchSideStatus done={todayProgress.done} total={todayProgress.total}
  closing={closing} timerRunning={s.timer.running} timerLabel={fmt(seconds)} onTasks={openTodayTasks} onFocus={()=>expand('focus')}/>}
 <i className="notch-corner notch-corner-left" aria-hidden="true"/><i className="notch-corner notch-corner-right" aria-hidden="true"/><div className="notch-visual" ref={visual}><div className="notch-layout" ref={layout} onPointerDownCapture={e=>{if(openRef.current&&(e.target as HTMLElement).matches('input,textarea,select'))host('focus');}} onFocusCapture={e=>{if(e.target.matches('input,textarea,select'))host('focus');}}>
 {open&&!workspaceOpen&&<ResizeCorners layout={layout} onSave={(notchSize:any)=>{setManualHeightView(notchSize?contentView:null);dispatch({type:'settings',patch:{notchSize}});}}/>}
 <TaskCompletionCelebration key={completionPulse} active={open&&completionPulse>0} reducedMotion={s.settings.reducedMotion}/>
 <div className="notch-rail" onClick={e=>{if((e.target as HTMLElement).closest('button'))return;open?close():expand();}}>
  <div className="rail-leading">{music&&s.settings.musicEnabled&&!open?<button className="music-buddy" aria-label={`Open Spotify: ${music.title} by ${music.artist}`} title={`${music.title} · ${music.artist}`} onClick={()=>host('openSpotify')}>{music.artwork?<img src={music.artwork} alt="Album cover"/>:<span className="music-cover-fallback">♫</span>}<span className="music-bars" data-playing={music.playing} aria-hidden="true">{[0,1,2,3,4].map(i=><i key={i} style={{'--bar-delay':`${i*-.17}s`} as React.CSSProperties}/>)}</span></button>:<button className="buddy-button" onClick={sayHi} aria-label={`Say hi to ${mascotName}`}><Panda key={petLine} name={mascotName} mini mood={celebrate?'happy':s.settings.quiet?'sleep':'idle'}/></button>}
   {s.timer.running&&<span className="resting-rail-status" inert={open} aria-hidden={open||undefined}><button className="closed-timer" onClick={()=>expand('focus')} aria-label={`Open timer, ${fmt(seconds)} remaining`}>{fmt(seconds)}</button></span>}
  </div>
  <div className="camera-space" aria-hidden="true" style={{minWidth:config.notchWidth||180}}/>
  <div className="rail-menu">
   {todayProgress.total>0&&<span className="resting-rail-status" inert={open} aria-hidden={open||undefined}><ClosedTaskCount done={todayProgress.done} total={todayProgress.total} onOpen={openTodayTasks}/></span>}
   <Button variant="ghost" size="sm" className="menu-toggle" data-state={open?'open':'closed'} aria-expanded={open} onClick={e=>{e.stopPropagation();openRef.current?close():expand();}} aria-label={open?'Close menu':'Open menu'}><span className="menu-lines" data-open={open} aria-hidden="true"><span/><span/></span></Button>
  </div>
 </div>
 {!open&&petLine&&!inlineAlert&&<div className="panda-speech t-panel-enter" role="status" key={petLine}>{petLine}</div>}
 {inlineAlert&&(inlineAlert.kind==='wellness'?<PandaBanner name={mascotName} alert={inlineAlert} duration={reminderDisplayMs(s)} onDone={()=>dispatch({type:'dismissAlert',id:inlineAlert.id})}/>:<div className="timer-alert" role="status"><div className="timer-alert-copy"><strong>{inlineAlert.title}</strong><span>{inlineAlert.sub}</span></div><Button variant="secondary" size="sm" onClick={()=>{dispatch({type:'dismissAlert',id:inlineAlert.id});expand('focus');}}>See timer</Button></div>)}
 {(open||closing)&&<div className="open-content" inert={closing&&!open}>
 <header className="panel-heading"><span className="panel-date"><strong>{new Date(now).getDate()}</strong><span> {new Date(now).toLocaleDateString('en-GB',{month:'long'})}, {new Date(now).toLocaleDateString('en-GB',{weekday:'long'})}</span></span>{native&&config.workspaceSupported===true&&<WorkspaceAction active={workspaceOpen} onOpen={openWorkspace} onDock={()=>host('dockWorkspace')}/>}<Button variant="ghost" size="sm" className="icon-button" aria-label={tab==='settings'?`Back to ${navigationOptions.find(option=>option.value===resumeView(s))?.label||'Menu'}`:'Preferences'} onClick={()=>selectView(tab==='settings'?resumeView(stateRef.current):'settings')}>{tab==='settings'?<ArrowLeft size={14}/>:<Settings size={14}/>}</Button></header>
 {storageError&&<div className="error" role="alert">{storageError}<button onClick={exportData}>Export backup</button></div>}
 <div className="panel-body" ref={panelBody}>
 {tab!=='settings'&&(showNavigation||presentation==='window')&&<SegmentedControl variant="notch" className="panda-tabs" label="Panda views" value={tab} onValueChange={navigate} options={navigationOptions}/>}

 <div className="view-scroll" ref={view}>
 {edit?<Editor item={edit} onClose={()=>setEdit(null)} onSave={(a:any)=>{dispatch(a);setEdit(null);}} onDelete={()=>{if(edit.kind==='task')remove(edit);else dispatch({type:'deleteEvent',id:edit.id});setEdit(null);}} onPin={()=>{dispatch({type:'pin',id:edit.id});setEdit(null);}} onMove={(delta:number)=>{dispatch({type:'move',id:edit.id,delta});notify('Task moved');}}/>:
 tab==='today'?<MenuHome onScreenshot={()=>{if(native)host('captureText');else notify('Screen capture is available in the Mac app.');}} onNavigate={navigate} events={s.events} now={now} eventColor={event=>s.tasks.find((task:any)=>task.calendarLink?.eventId===event.eventId&&task.calendarLink?.calendarId===event.calendarId)?.calendarLink?.color} onOpenCalendar={()=>{if(native)host('openCalendarApp');else notify('Open Panda on your Mac to view this event in Calendar.');}}/>:
 tab==='tasks'?(todoPeriod==='month'?<MonthTaskProgress s={s} now={now} heading={<TodoPeriodSwitch value={todoPeriod} onChange={changeTodoPeriod}/>}/>:<TaskPlanner onSaveEvidence={saveCampaignEvidence} onDeleteTask={remove} onDeleteCalendarTime={removeCalendarTime} editingTask={renamingTask} onCreateTask={createCalendarTask} heading={<TodoPeriodSwitch value={todoPeriod} onChange={changeTodoPeriod}/>} s={s} info={calendarInfo} dispatch={dispatch} active={planning} layoutActive={planningLayout} onToggle={()=>setPlannerExpanded(!planningRef.current)} notify={notify} now={now} renderTasks={(nodeForTask:any,scheduleForTask:any,highlightedTask:string|null)=><div className="task-list" inert={planningContracting}><AnimatePresence initial={false}>{visibleTasks(s,now).map((t:any)=>row(t,nodeForTask(t),<button type="button" aria-label={`Edit ${t.title}`} title="Edit task name" onClick={e=>{e.stopPropagation();if(planningLayout)scheduleForTask?.(t);else setRenamingTask(t.id);}}><Pencil size={12}/></button>,highlightedTask===t.id))}</AnimatePresence>
 <form className="task-row add-todo-row" onSubmit={add}><span className="empty-checkbox" aria-hidden="true"/>{addingTodo||s.draft?<input ref={input} autoFocus aria-label="Add a to-do" placeholder="Add a to-do" value={s.draft} maxLength={500} onChange={e=>dispatch({type:'draft',value:e.target.value})} onBlur={()=>{if(!s.draft.trim())setAddingTodo(false);}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setAddingTodo(false);dispatch({type:'draft',value:''});}}}/>:<button type="button" className="add-todo-placeholder" onClick={()=>setAddingTodo(true)}>Add a to-do</button>}</form></div>}/>)
 :tab==='tracker'?<Tracker trackers={s.trackers} now={now} dispatch={dispatch} notify={notify}/>
 :tab==='focus'?<FocusTimer s={s} seconds={seconds} dispatch={dispatch} onStart={close}/>
 :tab==='pins'?<Pins pins={s.pins} dispatch={dispatch} notify={notify}/>:tab==='reminders'?<Reminders s={s} dispatch={dispatch}/>:tab==='ideas'?<ProjectIdeas session={projectIdeasSession.current} ideas={s.projectIdeas??[]} onSave={saveIdea} onDelete={deleteIdea} wide={workspaceOpen}/>:tab==='dump'?<IdeasCanvas s={s} dispatch={dispatch} notify={notify}/>:<SettingsView s={s} calendarInfo={calendarInfo} config={config} dispatch={dispatch} exportData={exportData} importData={importData} preview={()=>dispatch({type:'nudge'})}/>}
 </div>
 </div>
 </div>}

 </div></div><div className="toast-position" ref={toastPosition}>
 {canPullToWindow&&<div className="notch-pull-anchor" inert={closing}>
  <PullToDetach onDetach={openWorkspace}
   onTearOff={config.tearOffSupported===true?geometry=>host('tearOffWorkspace',geometry):undefined}
   onTearOffSettled={config.tearOffSettleSupported===true?()=>host('tearOffSettled'):undefined}
   onActiveChange={setPullActive} reducedMotion={s.settings.reducedMotion}/>
 </div>}
 <div className="notch-feedback-stack"><AnimatePresence>{calendarAlert&&<motion.div className="calendar-notice-layer" key={`calendar-${calendarAlert.id}`} initial={{opacity:0,transform:'translateY(6px) scale(.98)'}} animate={{opacity:1,transform:'translateY(0px) scale(1)'}} exit={{opacity:0,transform:'translateY(4px)'}} transition={{duration:.18,ease:[.23,1,.32,1]}}><CalendarNotice alert={calendarAlert} now={now} onDismiss={()=>dispatch({type:'dismissAlert',id:calendarAlert.id})} onSnooze={()=>dispatch({type:'snoozeAlert',id:calendarAlert.id})}/></motion.div>}{toast&&open&&<motion.div className="toast" key={toast.text} role="status" initial={{opacity:0,y:6,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:4}} transition={{duration:.18}}><span className={`toast-symbol ${toast.text.includes('removed')?'neutral':''}`} aria-hidden="true">{toast.text.includes('removed')?<Trash2 size={12}/>:<Check size={13}/>}</span><span className="toast-message">{toast.text}</span>{toast.undo&&<Button variant="secondary" size="sm" onClick={()=>{setToast(null);toast.undo();}}>Undo</Button>}</motion.div>}</AnimatePresence></div></div></div></div></MotionConfig>;
}
function Empty({title,body}:{title:string;body:string}){return <div className="empty"><Panda mood="idle" mini/><strong>{title}</strong><p>{body}</p></div>;}
function Editor({item,onClose,onSave,onDelete,onPin,onMove}:any){const [title,setTitle]=useState(item.title),[section,setSection]=useState(item.section||'today'),[due,setDue]=useState(item.due?dateInput(item.due):''),[start,setStart]=useState(dateInput(item.start||Date.now())),[end,setEnd]=useState(dateInput(item.end||Date.now()+1800000));const task=item.kind==='task';return <form className="editor" onSubmit={e=>{e.preventDefault();if(!title.trim())return;if(task)onSave({type:'edit',id:item.id,title,section,due:due?new Date(due).getTime():null});else if(new Date(end)>new Date(start)){if(item.kind==='event')onDelete();onSave({type:'addEvent',title,start:new Date(start).getTime(),end:new Date(end).getTime()});}}}><div className="section-label"><span>{task?'TASK DETAILS':'SAMPLE EVENT'}</span><button type="button" onClick={onClose} aria-label="Close editor"><X size={16}/></button></div><Input label={task?'Your little to-do':'Event title'} autoFocus maxLength={500} value={title} onChange={e=>setTitle(e.target.value)}/>{task?<><label className="field">Keep it in<select value={section} onChange={e=>setSection(e.target.value)}><option value="today">Today</option><option value="later">Later</option></select></label><label className="field">Remind me · optional<input type="datetime-local" value={due} onChange={e=>setDue(e.target.value)}/></label><div className="edit-tools"><button type="button" onClick={onPin}><Pin size={14}/>{item.pinned?'Unpin':'Pin task'}</button><button type="button" aria-label="Move task up" onClick={()=>onMove(-1)}><ArrowUp size={14}/></button><button type="button" aria-label="Move task down" onClick={()=>onMove(1)}><ArrowDown size={14}/></button></div></>:<><label className="field">Starts<input type="datetime-local" required value={start} onChange={e=>setStart(e.target.value)}/></label><label className="field">Ends<input type="datetime-local" required min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label>{new Date(end)<=new Date(start)&&<p className="error">End time must be after the start.</p>}</>}<div className="edit-footer"><Button type="submit" disabled={!title.trim()||!task&&new Date(end)<=new Date(start)}>Save changes</Button>{item.kind!=='newEvent'&&<button type="button" className="icon-button" aria-label={task?'Delete task':'Delete event'} onClick={onDelete}><Trash2 size={16}/></button>}</div></form>;}
function NotchSizeSettings({size,onSave,availableHeight}:any){
 const [width,setWidth]=useState(String(size?.width||400)),[height,setHeight]=useState(String(size?.height||360));
 useEffect(()=>{setWidth(String(size?.width||400));setHeight(String(size?.height||360));},[size?.width,size?.height]);
 const maxWidth=Math.min(720,screen.availWidth-60),maxHeight=availableHeight||screen.availHeight-30;
 const save=(e:React.FormEvent)=>{e.preventDefault();onSave({width:Math.round(Math.max(400,Math.min(maxWidth,Number(width)||400))),height:Math.round(Math.max(260,Math.min(maxHeight,Number(height)||360))),heightView:'today'});};
 return <form className="notch-size-settings" onSubmit={save}><h2>Notch size</h2><div className="size-fields"><label>Width<input aria-label="Notch width" type="number" min={400} max={maxWidth} value={width} onChange={e=>setWidth(e.target.value)}/></label><label>Height<input aria-label="Notch height" type="number" min={260} max={maxHeight} value={height} onChange={e=>setHeight(e.target.value)}/></label></div><div className="size-actions"><Button type="button" variant="ghost" size="sm" onClick={()=>onSave(null)}>Reset size</Button><Button type="submit" variant="secondary" size="sm">Apply size</Button></div></form>;
}
function SettingsView({s,calendarInfo,config,dispatch,exportData,importData,preview}:any){const c=s.settings,patch=(p:any)=>dispatch({type:'settings',patch:p});return <div className="settings-view"><div className="settings-intro"><Panda mood="wave" mini/><p>A few small things,<br/><strong>just the way you like them.</strong></p></div><div className="mascot-setting"><Input label="Panda’s name" maxLength={24} value={c.mascotName??'Bubu'} onChange={e=>patch({mascotName:e.target.value})} onBlur={()=>patch({mascotName:c.mascotName?.trim()||'Bubu'})}/></div><NotchSizeSettings size={c.notchSize} availableHeight={config.availableHeight} onSave={(notchSize:any)=>patch({notchSize})}/><h2>Little reminders</h2><ReminderDuration seconds={c.reminderDisplaySeconds??5} onSave={(seconds:number)=>patch({reminderDisplaySeconds:seconds})}/><div className="setting-row"><span>Between</span><div className="hours"><select aria-label="Nudges start hour" value={c.startHour} onChange={e=>patch({startHour:+e.target.value})}>{Array.from({length:24},(_,i)=><option key={i} value={i}>{String(i).padStart(2,'0')}:00</option>)}</select><span>and</span><select aria-label="Nudges end hour" value={c.endHour} onChange={e=>patch({endHour:+e.target.value})}>{Array.from({length:24},(_,i)=><option key={i} value={i}>{String(i).padStart(2,'0')}:00</option>)}</select></div></div><p className="muted">Nudges wait during focus. Calendar blocks won’t silence them.</p><h2>Your focus rhythm</h2><div className="duration-grid">{[['focusMinutes','Focus'],['shortMinutes','Short break'],['longMinutes','Long break']].map(([key,label])=><label key={key}>{label}<select value={c[key]} onChange={e=>patch({[key]:+e.target.value})}>{Array.from(new Set([1,...Array.from({length:24},(_,i)=>(i+1)*5),c[key]])).sort((a,b)=>a-b).map(v=><option key={v} value={v}>{v} min</option>)}</select></label>)}</div><h2>Make it comfortable</h2><div className="toggle-settings"><Checkbox label="Quiet mode" description="Pause all automatic reminder pop-ups." checked={c.quiet} onCheckedChange={v=>patch({quiet:!!v})}/><Checkbox label="Gentler motion" description="Keep the panda still and transitions simple." checked={c.reducedMotion} onCheckedChange={v=>patch({reducedMotion:!!v})}/><Checkbox label="Spotify in the notch" description="Show Spotify’s cover art from Brave. Requires Automation access and Brave’s “Allow JavaScript from Apple Events” setting." checked={c.musicEnabled===true} onCheckedChange={v=>patch({musicEnabled:!!v})}/><Checkbox label="Soft panda sounds" description="Panda taps, completed tasks, and audible reminders." checked={c.mascotSounds} onCheckedChange={v=>patch({mascotSounds:!!v})}/><Checkbox label="Session completion sound" description="A gentle chime when focus or a break finishes, even with the notch closed." checked={c.sound} onCheckedChange={v=>patch({sound:!!v})}/>{native&&<Checkbox label="Open Panda when I log in" checked={!!config.launchAtLogin} onCheckedChange={v=>host('login',{enabled:!!v})}/>}</div><h2>Your calendar</h2><Button variant="secondary" size="sm" onClick={openCalendar}><ArrowUpRight size={13}/> Open calendar</Button><CalendarConnection s={s} info={calendarInfo} dispatch={dispatch}/><div className="setting-row"><label htmlFor="lead">Remind before events</label><select id="lead" value={c.leadMinutes} onChange={e=>patch({leadMinutes:+e.target.value})}>{[1,5,10,15].map(v=><option key={v} value={v}>{v} min</option>)}</select></div>{s.calendar.mode==='sample'&&<Button variant="secondary" size="sm" onClick={()=>dispatch({type:'sampleEvents'})}>Refresh sample day</Button>}<h2>Safe in your little corner</h2><p className="muted">Tasks, timer, and preferences stay on this Mac. Import replaces this app’s current data; export a backup first.</p><div className="backup-actions"><Button size="sm" variant="secondary" onClick={exportData}><Download size={14}/> Export backup</Button><Button size="sm" variant="ghost" onClick={importData}><Upload size={14}/> Import</Button></div><p className="shortcut-note">Quick capture from anywhere <kbd>⌃ ⌥ Space</kbd></p>{config.shortcutError&&<p className="error">{config.shortcutError}</p>}<p className="about">Panda 1.0 · made for your everyday<br/>Arc UI controls · Bencho-inspired interactions</p></div>;}

function Reminders({s,dispatch}:any){
 const [title,setTitle]=useState(''),[interval,setIntervalValue]=useState(60),[adding,setAdding]=useState(false),[sound,setSound]=useState(true);
 const add=(e:React.FormEvent)=>{e.preventDefault();if(!title.trim())return;dispatch({type:'addReminder',title,intervalMinutes:interval,sound});setTitle('');setSound(true);setAdding(false);};
 return <div className="reminder-view"><div className="reminder-list">{s.reminders.map((r:any)=><div className="reminder-row" key={r.id}><Checkbox checked={r.enabled} aria-label={`Enable ${r.title}`} onCheckedChange={()=>dispatch({type:'toggleReminder',id:r.id})}/><div><strong>{r.title}</strong><label>Every <select aria-label={`Interval for ${r.title}`} value={r.intervalMinutes} onChange={e=>dispatch({type:'editReminder',id:r.id,intervalMinutes:+e.target.value})}>{[15,30,45,60,90,120,180].map(v=><option key={v} value={v}>{v<60?`${v} min`:`${v/60} ${v===60?'hour':'hours'}`}</option>)}</select></label></div><div className="reminder-actions"><Button variant="ghost" size="sm" className="reminder-action" aria-label={`Sound for ${r.title}`} aria-pressed={r.sound!==false} title={r.sound===false?'Silent reminder':'Sound on'} onClick={()=>dispatch({type:'editReminder',id:r.id,sound:r.sound===false})}>{r.sound===false?<VolumeX size={13}/>:<Volume2 size={13}/>}</Button><Button variant="secondary" size="sm" className="reminder-action" aria-label={`Preview ${r.title}`} onClick={()=>dispatch({type:'nudge',reminderId:r.id})}><Play size={12}/></Button><Button variant="ghost" size="sm" className="reminder-action" aria-label={`Delete ${r.title}`} onClick={()=>dispatch({type:'deleteReminder',id:r.id})}><Trash2 size={12}/></Button></div></div>)}{adding&&<form id="new-reminder-form" className="reminder-form" onSubmit={add}><div className="reminder-form-heading"><span>NEW REMINDER</span><Button variant="ghost" size="sm" aria-label="Cancel new reminder" onClick={()=>setAdding(false)}><X size={13}/></Button></div><Input label="Remind me to…" autoFocus maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/><div className="reminder-form-bottom"><label>Every <select aria-label="New reminder interval" value={interval} onChange={e=>setIntervalValue(+e.target.value)}>{[15,30,60,90,120,180].map(v=><option value={v} key={v}>{v} min</option>)}</select></label><Checkbox label="Sound" checked={sound} onCheckedChange={v=>setSound(!!v)}/></div></form>}</div><div className="reminder-footer"><Checkbox label="Pause reminders" checked={s.settings.quiet} onCheckedChange={v=>dispatch({type:'settings',patch:{quiet:!!v}})}/>{adding?<Button variant="secondary" size="sm" type="submit" form="new-reminder-form" disabled={!title.trim()}>Add reminder</Button>:<Button variant="secondary" size="sm" onClick={()=>setAdding(true)}><Plus size={12}/> Add reminder</Button>}</div></div>;
}

function CalendarConnection({s,info,dispatch}:any){
 const connected=s.calendar.mode==='connected';
 const choose=(id:string,on:boolean)=>dispatch({type:'calendarSelect',ids:on?[...s.calendar.selectedIds,id]:s.calendar.selectedIds.filter((v:string)=>v!==id)});
 return <div className="calendar-connection">{!native?<p className="muted">Calendar connection is available in the Mac app. Open Panda → Preferences → Your calendar. The browser preview uses sample data.</p>:<><p className="muted">Uses your Mac’s existing calendar sync. Add your Google account in Calendar → Add Account → Google, then choose its calendars here.</p>{info.status==='denied'&&<p className="calendar-message" role="status">Calendar access is off. Enable Panda in System Settings → Privacy &amp; Security → Calendars, then refresh.</p>}{info.status==='error'&&<p className="calendar-message" role="status">Couldn’t read calendars. {info.message}</p>}{info.status==='authorized'?<><div className="calendar-options">{info.calendars.length?info.calendars.map((c:any)=><Checkbox key={c.id} label={c.title} description={c.source} checked={connected&&s.calendar.selectedIds.includes(c.id)} onCheckedChange={v=>choose(c.id,!!v)}/>):<p className="muted">No calendars found yet. Add your Google account to Mac Calendar, then refresh here.</p>}</div><div className="calendar-actions"><Button size="sm" variant="secondary" onClick={()=>host('calendarRefresh')}>Refresh</Button><Button size="sm" variant="ghost" onClick={()=>host('openCalendarApp')}>Mac Calendar</Button>{connected&&<Button size="sm" variant="ghost" onClick={()=>dispatch({type:'calendarDisconnect'})}>Disconnect</Button>}</div>{connected&&<p className="muted">{s.calendar.selectedIds.length} selected · automatic sync through Mac Calendar</p>}</>:<div className="calendar-actions"><Button size="sm" variant="secondary" onClick={()=>host('calendarConnect')}>Connect Mac Calendar</Button><Button size="sm" variant="ghost" onClick={()=>host('openCalendarApp')}>Mac Calendar</Button></div>}<p className="calendar-access-note">macOS asks for calendar access. Panda reads selected calendars. The expanded calendar creates and updates events for tasks you schedule; existing unrelated events stay untouched.</p></>}</div>;
}

function ReminderDuration({seconds,onSave}:{seconds:number;onSave:(n:number)=>void}){
 const [draft,setDraft]=useState(String(seconds));useEffect(()=>setDraft(String(seconds)),[seconds]);
 const save=()=>{const n=draft.trim()?Number(draft):seconds;const value=Number.isFinite(n)?Math.min(60,Math.max(3,Math.round(n))):seconds;setDraft(String(value));onSave(value);};
 return <div className="reminder-duration-setting"><label htmlFor="reminder-duration">Reminder display time</label><div><input id="reminder-duration" type="number" min={3} max={60} step={1} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={save} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/><span>seconds</span></div><p>Water, posture, and custom banners · 3–60 seconds.</p></div>;
}
