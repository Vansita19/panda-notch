import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {CalendarDays,SquareCheck,X,Unlink,ChevronUp,ChevronDown,Plus} from 'lucide-react';
import {Button} from '../arc/button/button';
import {Checkbox} from '../arc/checkbox/checkbox';
import {host,native} from '../bridge';
import {writeCalendar} from '../calendar-write';
import {renameTaskWithCalendar} from '../task-rename.mjs';
import {dayRange,timeAt,hoverHourAt,selectionRange,moveRange,layoutEvents,mergePlannerEvents,plannerColors,validSlot} from '../planner.mjs';
import {visibleTasks} from '../model.mjs';
import {taskSchedule,taskScheduleForDay} from '../task-schedule.mjs';
import {isDeleteKeyEvent} from '../task-delete-key.mjs';
import {plannerMoveDelta,plannerHourLabel} from '../planner-viewport.mjs';
import {TaskPriorityChoices} from './TaskPriority';
import {CampaignEvidence} from './CampaignToday';
import {NewEventComposer} from './NewEventComposer';
import {eventDraftUpdate,stepEventTime,anchoredPosition} from '../event-details.mjs';
import './task-planner.css';

const formatClock=(ms:number,timezone?:string)=>new Date(ms).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',hour12:true,...(timezone?{timeZone:timezone}:{})});
const inputTime=(ms:number,timezone?:string)=>{if(timezone)return new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);const d=new Date(ms);return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;};
const campaignTime=(task:any)=>task?.plannedTime?.timezone==='Asia/Kolkata'||!task?.calendarLink&&task?.campaign?.campaign_id==='november-2026';
type Mode='calendar'|'list';
type Slot={start:number;end:number};
type Pointer={pointerId:number;clientX:number;clientY:number};
type Gesture={mode:'create';pointerId:number;anchor:number;pointer:Pointer}|{
 mode:'resize'|'move'|'move-pending';pointerId:number;task:any;time:Slot;pointer:Pointer;originX:number;originY:number;originGridY:number;
};
type Props={
 s:any; info:any; dispatch:(action:any)=>void; mode:Mode; onToggleView:()=>void;
 renderTasks:(showDetails:(task:any,target:HTMLElement)=>void)=>React.ReactNode;
 notify:(message:string)=>void; now:number; heading:React.ReactNode;
 onCreateTask:(values:{title:string;start:number;end:number;calendarId:string;localTimezone?:string})=>Promise<any>;
 onDeleteTask:(task:any)=>Promise<any>; onDeleteCalendarTime:(task:any)=>Promise<any>;
 onCompleteTask?:(task:any)=>void; editingTask?:string|null; onSaveEvidence?:(id:string,evidence:any[])=>boolean;
};
const quarterHour=15*60_000;

export function TaskPlanner({s,info,dispatch,mode,onToggleView,renderTasks,notify,now,heading,onCreateTask,onDeleteTask,onDeleteCalendarTime,onCompleteTask,editingTask,onSaveEvidence}:Props){
 const calendar=mode==='calendar';
 const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState(''),[selected,setSelected]=useState<string|null>(null),[editorFloor,setEditorFloor]=useState(0);
 const [ghost,setGhost]=useState<(Slot&{selecting:boolean})|null>(null),[creating,setCreating]=useState<Slot|null>(null),[preview,setPreview]=useState<any>(null);
 const root=useRef<HTMLDivElement>(null),grid=useRef<HTMLDivElement>(null),calendarViewport=useRef<HTMLDivElement>(null);
 const detailAnchor=useRef<HTMLElement|null>(null),ghostAnchor=useRef<HTMLDivElement>(null),calendarPoint=useRef<number|null>(null),calendarScroll=useRef(0);
 const interaction=useRef<Gesture|null>(null),frame=useRef(0),busyRef=useRef<string|null>(null),ignoreClick=useRef<string|null>(null);
 const removalGuard=useRef<{invalidate:()=>boolean;restore:()=>void}|null>(null),latest=useRef<any>(null);

 const tasks=visibleTasks(s,now),timezone=tasks.some(campaignTime)?'Asia/Kolkata':undefined;
 const startHour=s.settings.plannerStart??7,endHour=s.settings.plannerEnd??23,range=dayRange(now,startHour,endHour,timezone);
 const clock=(ms:number)=>formatClock(ms,timezone);
 const writable=(info.calendars??[]).filter((c:any)=>c.writable&&s.calendar.selectedIds.includes(c.id));
 const calendarId=writable.find((c:any)=>c.id===info.defaultCalendarId)?.id||writable[0]?.id||'';
 const syncCalendar=native&&s.calendar.mode==='connected'&&!!calendarId;
 const canEditTime=(task:any)=>!!task&&(!native||taskSchedule(task)?.local||!task.calendarLink||syncCalendar);
 const events=calendar?layoutEvents(mergePlannerEvents(s.events,tasks,preview),range):[];
 const current=tasks.find((task:any)=>task.id===selected);

 const updateGhost=(slot:(Slot&{selecting:boolean})|null)=>setGhost(previous=>previous?.start===slot?.start&&previous?.end===slot?.end&&previous?.selecting===slot?.selecting?previous:slot);
 const stopGesture=()=>{
  if(frame.current)cancelAnimationFrame(frame.current);
  frame.current=0;interaction.current=null;setGhost(null);
 };
 const clear=()=>{stopGesture();setCreating(null);setPreview((value:any)=>value?.phase==='saving'||value?.phase==='committed'?value:null);};
 const closeDetails=()=>{setSelected(null);detailAnchor.current=null;setEditorFloor(0);};
 const showDetails=(task:any,target:HTMLElement)=>{
  clear();
  detailAnchor.current=target.closest?.<HTMLElement>(calendar?'.planner-event':'.task-row')??target;
  setSelected(task.id);
 };
 const closeCreation=()=>{clear();grid.current?.focus({preventScroll:true});};
 const openCreation=(slot:Slot|null)=>{
  if(!slot||busyRef.current)return;
  clear();closeDetails();setCreating(slot);setGhost({...slot,selecting:true});
 };
 const createCalendarTask=async(title:string)=>{
  if(!creating||busyRef.current)return {ok:false,error:'Calendar is still saving the previous change.'};
  busyRef.current='new-calendar-task';setBusy('new-calendar-task');
  try{
   const result=await onCreateTask({title,...creating,calendarId,...(native&&!syncCalendar?{localTimezone:timezone??'local'}:{})});
   if(result.task&&!result.ok)notify(result.error||'Task added, but Calendar could not save its time.');
   return result;
  }catch(reason:any){return {ok:false,error:reason?.message||'Could not add this task. Try again.'};}
  finally{busyRef.current=null;setBusy(null);}
 };
 const submit=async(task:any,slot:Slot)=>{
  if(busyRef.current)return {ok:false,error:'Calendar is still saving the previous change.'};
  if(!canEditTime(task))return {ok:false,error:'Connect the calendar that owns this task to change its time.'};
  busyRef.current=task.id;setBusy(task.id);setError('');
  stopGesture();setPreview({taskId:task.id,title:task.title,...slot,phase:'saving'});
  try{
   let acknowledged=slot;
   if(taskSchedule(task)?.local||campaignTime(task)||native&&!syncCalendar){
    dispatch({type:'taskPlannedTime',id:task.id,time:{...slot,timezone:campaignTime(task)?'Asia/Kolkata':'local',...(task.plannedTime?.color?{color:task.plannedTime.color}:{})}});
   }else if(native){
    const result=await writeCalendar({operation:'save',taskId:task.id,title:task.title,calendarId:task.calendarLink?.calendarId||calendarId,...slot});
    if(result.event)acknowledged={start:result.event.start,end:result.event.end};
   }else{
    dispatch({type:'taskCalendarLinked',id:task.id,link:{eventId:task.calendarLink?.eventId||crypto.randomUUID(),calendarId:'preview',...slot,missing:false}});
   }
   setPreview({taskId:task.id,title:task.title,...acknowledged,phase:'committed'});
   return {ok:true,slot:acknowledged,title:task.title};
  }catch(reason:any){
   setPreview(null);setError(reason.message);
   return {ok:false,error:reason.message};
  }finally{busyRef.current=null;setBusy(null);}
 };
 useLayoutEffect(()=>{
  if(preview?.phase!=='committed')return;
  const link=taskSchedule(tasks.find((task:any)=>task.id===preview.taskId));
  if(link?.start===preview.start&&link.end===preview.end)setPreview(null);
 },[preview,s.tasks]);

 latest.current={range,submit,clear,openCreation,closeCreation,creating,selected,tasks};
 useLayoutEffect(()=>{
  clear();closeDetails();ignoreClick.current=null;
  if(calendar&&calendarViewport.current)calendarViewport.current.scrollTop=calendarScroll.current;
 },[mode]);
 useLayoutEffect(()=>{
  const point=calendarPoint.current;
  if(point!==null&&(point<range.start||point>=range.end)){calendarPoint.current=null;clear();closeDetails();}
 },[range.start,range.end]);
 useEffect(()=>()=>{if(frame.current)cancelAnimationFrame(frame.current);},[]);

 const gestureSlot=(gesture:Gesture,y:number)=>{
  const rect=grid.current?.getBoundingClientRect();
  if(!rect)return null;
  const range=latest.current.range,at=timeAt(y-rect.top,rect.height,range);
  if(at===null)return null;
  if(gesture.mode==='create')return selectionRange(gesture.anchor,at,range);
  if(gesture.mode==='resize')return {start:gesture.time.start,end:Math.max(gesture.time.start+quarterHour,at)};
  return moveRange(gesture.time.start,gesture.time.end,plannerMoveDelta(y,rect.top,gesture.originGridY,rect.height,range.end-range.start),range);
 };
 const paintGesture=()=>{
  frame.current=0;const gesture=interaction.current;
  if(!gesture||gesture.mode==='move-pending')return;
  const slot=gestureSlot(gesture,gesture.pointer.clientY);
  if(!slot)return;
  if(gesture.mode==='create')updateGhost({...slot,selecting:true});
  else setPreview((last:any)=>last?.taskId===gesture.task.id&&last?.start===slot.start&&last?.end===slot.end?last:{taskId:gesture.task.id,title:gesture.task.title,...slot,phase:'moving'});
 };
 const queueGesture=()=>{if(!frame.current)frame.current=requestAnimationFrame(paintGesture);};
 useEffect(()=>{
  const move=(event:PointerEvent)=>{
   const gesture=interaction.current;
   if(!gesture||gesture.pointerId!==event.pointerId)return;
   if(gesture.mode==='move-pending'){
    if(Math.hypot(event.clientX-gesture.originX,event.clientY-gesture.originY)<4)return;
    gesture.mode='move';ignoreClick.current=gesture.task.id;
   }
   gesture.pointer=event;queueGesture();
  };
  const finish=(event:PointerEvent)=>{
   const gesture=interaction.current;
   if(!gesture||gesture.pointerId!==event.pointerId)return;
   if(gesture.mode==='move-pending'){stopGesture();return;}
   const slot=gestureSlot(gesture,event.clientY);
   if(!slot||gesture.mode!=='create'&&slot.start===gesture.time.start&&slot.end===gesture.time.end){latest.current.clear();return;}
   if(gesture.mode==='create'){latest.current.openCreation(slot);return;}
   void latest.current.submit(gesture.task,slot);
  };
  const cancel=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||!(interaction.current||latest.current.selected||latest.current.creating))return;
   event.preventDefault();event.stopImmediatePropagation();
   if(busyRef.current)return;
   if(latest.current.creating)latest.current.closeCreation();else latest.current.clear();
   closeDetails();
  };
  const pointerCancel=()=>latest.current.clear();
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',pointerCancel);window.addEventListener('keydown',cancel,true);
  return()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',pointerCancel);window.removeEventListener('keydown',cancel,true);};
 },[]);

 const beginSelection=(event:React.PointerEvent)=>{
  if(event.button!==0||!grid.current||interaction.current||busyRef.current||creating||(event.target as Element).closest('.planner-event,button,input,select,textarea,a,[role=button]'))return;
  const rect=grid.current.getBoundingClientRect();
  if(event.clientX<rect.left+40)return;
  const at=timeAt(event.clientY-rect.top,rect.height,range),slot=selectionRange(at,at,range);
  if(at===null||!slot)return;
  event.preventDefault();event.stopPropagation();clear();closeDetails();grid.current.setPointerCapture(event.pointerId);
  interaction.current={mode:'create',pointerId:event.pointerId,anchor:at,pointer:event};
  updateGhost({...slot,selecting:true});
 };
 const beginChange=(event:React.PointerEvent,task:any,mode:'resize'|'move-pending')=>{
  const time=taskSchedule(task);
  if(event.button!==0||busyRef.current||!canEditTime(task)||!time)return;
  event.preventDefault();event.stopPropagation();clear();closeDetails();ignoreClick.current=null;
  event.currentTarget.setPointerCapture(event.pointerId);
  interaction.current={mode,time,task,pointerId:event.pointerId,pointer:event,originX:event.clientX,originY:event.clientY,originGridY:event.clientY-(grid.current?.getBoundingClientRect().top??0)};
  if(mode==='resize')queueGesture();
 };
 const keyboardSelection=(event:React.KeyboardEvent)=>{
  if(event.target!==grid.current||interaction.current||busyRef.current||creating||!['ArrowDown','ArrowUp','Enter',' '].includes(event.key))return;
  event.preventDefault();event.stopPropagation();
  const point=calendarPoint.current??range.start;
  if(event.key==='Enter'||event.key===' '){openCreation(selectionRange(point,point+2*quarterHour,range));return;}
  const next=Math.max(range.start,Math.min(range.end-quarterHour,point+(event.key==='ArrowDown'?quarterHour:-quarterHour)));
  calendarPoint.current=next;
  const slot=selectionRange(next,next+2*quarterHour,range);
  if(slot)updateGhost({...slot,selecting:false});
  const viewport=calendarViewport.current, rect=grid.current?.getBoundingClientRect();
  if(!viewport||!rect)return;
  const bounds=viewport.getBoundingClientRect(),y=rect.top+(next-range.start)/(range.end-range.start)*rect.height;
  if(y<bounds.top+12)viewport.scrollTop-=bounds.top+12-y;
  else if(y>bounds.bottom-12)viewport.scrollTop+=y-bounds.bottom+12;
 };
 const calendarScrolled=()=>{
  calendarScroll.current=calendarViewport.current?.scrollTop??0;
  if(interaction.current)queueGesture();
  if(selected)closeDetails();
 };
 const calendarHover=(event:React.PointerEvent)=>{
  if(interaction.current||creating||busyRef.current)return;
  if((event.target as Element).closest('.planner-slot-add'))return;
  if((event.target as Element).closest('.planner-event,button,input,select,textarea,a')){updateGhost(null);return;}
  const rect=grid.current?.getBoundingClientRect();
  if(!rect||event.clientX<rect.left+40){updateGhost(null);return;}
  const slot=hoverHourAt(event.clientY-rect.top,rect.height,range);
  if(slot){calendarPoint.current=slot.start;updateGhost({...slot,selecting:false});}
 };
 const deleteFocused=async(event:React.KeyboardEvent)=>{
  if(!isDeleteKeyEvent(event.nativeEvent??event))return;
  const item=(event.target as HTMLElement).closest?.<HTMLElement>('[data-delete-task]');
  if(!item||!root.current?.contains(item))return;
  const task=latest.current.tasks.find((task:any)=>task.id===item.dataset.deleteTask),kind=item.dataset.deleteKind;
  if(!task||kind!=='task'&&kind!=='event'||kind==='event'&&(!canEditTime(task)||!taskSchedule(task)))return;
  event.preventDefault();event.stopPropagation();
  if(busyRef.current||interaction.current||creating||editingTask)return;
  const guard=removalGuard.current;
  if(guard&&!guard.invalidate())return;
  busyRef.current=task.id;setBusy(task.id);
  try{
   const remove=kind==='event'?onDeleteCalendarTime:onDeleteTask;
   if((await remove(task))?.ok===false){guard?.restore();return;}
   clear();closeDetails();
   if(calendar)grid.current?.focus({preventScroll:true});
   else root.current?.querySelector<HTMLElement>('.add-todo-placeholder,.add-todo-row input')?.focus({preventScroll:true});
  }catch(reason:any){guard?.restore();notify(reason?.message||'Could not remove this item.');}
  finally{busyRef.current=null;setBusy(null);}
 };

 const saveDetails=async(values:any)=>{
  if(!current)return {ok:false};
  if(validSlot(values.start,values.end)){
   const result=await submit({...current,title:values.title},{start:values.start,end:values.end});
   if(result?.ok)dispatch({type:'edit',id:current.id,title:values.title});
   return result;
  }
  await renameTaskWithCalendar(current,values.title,{native,writeCalendar,dispatch});
  return {ok:true,title:values.title};
 };
 const unlinkDetails=async()=>{
  const result=await onDeleteCalendarTime(current);
  if(result?.ok)closeDetails();
  return result;
 };
 const hours=Array.from({length:endHour-startHour+1},(_,i)=>startHour+i),allDay=calendar?s.events.filter((event:any)=>event.allDay&&event.start<range.end&&event.end>range.start):[];
 return <div className="task-workspace" data-mode={mode} ref={root} onKeyDownCapture={deleteFocused} style={current&&!calendar?{minHeight:editorFloor}:undefined}>
  <div className="todo-heading-row">
   <div className="todo-heading">{heading}</div>
   {calendar&&<div className="planner-hours"><select aria-label="Day starts" value={startHour} onChange={e=>dispatch({type:'settings',patch:{plannerStart:+e.target.value}})}>{Array.from({length:endHour},(_,h)=><option key={h} value={h}>{plannerHourLabel(h,true)}</option>)}</select><span>–</span><select aria-label="Day ends" value={endHour} onChange={e=>dispatch({type:'settings',patch:{plannerEnd:+e.target.value}})}>{Array.from({length:24-startHour},(_,i)=>i+startHour+1).map(h=><option key={h} value={h}>{plannerHourLabel(h,true)}</option>)}</select></div>}
   <Button type="button" variant="secondary" size="sm" className="todo-mode-toggle" aria-label={calendar?'Show task list':'Show calendar'} title={calendar?'Show task list':'Show calendar'} onClick={onToggleView}>{calendar?<SquareCheck size={15} aria-hidden="true"/>:<CalendarDays size={15} aria-hidden="true"/>}</Button>
  </div>
  {calendar?<section className="planner-day" aria-label="Calendar view">
   <div className="planner-calendar-scroll" ref={calendarViewport} tabIndex={0} role="region" aria-label="Scrollable day calendar" onScroll={calendarScrolled}>
    {allDay.length>0&&<div className="planner-all-day">{allDay.map((event:any)=><span key={event.id}>{event.title} · all day</span>)}</div>}
    <div className="planner-grid" ref={grid} tabIndex={0} aria-label="Day calendar. Drag empty space to add a task. Use arrow keys to choose a time and Enter to name it." onKeyDown={keyboardSelection} onPointerDownCapture={beginSelection} onPointerMove={calendarHover} onPointerLeave={()=>{if(!interaction.current&&!creating)updateGhost(null);}}>
     {hours.map((hour,index)=><div className="planner-hour" style={{top:`${index/(hours.length-1)*100}%`}} key={hour}><span>{plannerHourLabel(hour)}</span><i/></div>)}
     {events.map((event:any)=>{
      const task=tasks.find((item:any)=>item.id===event.taskId);
      const time=taskSchedule(task),color=time?.color||'#62a8ff';
      return <div data-delete-task={task?.id} data-delete-kind={task?'event':undefined} data-phase={event.phase} className={`planner-event ${task&&canEditTime(task)?'linked-event':''} ${task?.done?'completed-event':''}`} key={event.id} style={{top:`${event.top*100}%`,height:`calc(${event.height*100}% - 1px)`,left:`calc(40px + (100% - 40px) * ${event.lane/event.lanes})`,width:`calc((100% - 40px) / ${event.lanes} - 3px)`,'--event-color':color} as React.CSSProperties}>
       <button type="button" aria-keyshortcuts={task?'Delete Backspace':undefined} title={`${event.title} · ${clock(event.start)} – ${clock(event.end)}`} aria-label={`${task?.done?'Completed, ':''}${event.title}, ${clock(event.start)} to ${clock(event.end)}`} draggable={false} onDragStart={e=>e.preventDefault()} onPointerDown={e=>beginChange(e,task,'move-pending')} onClick={e=>{
        if(ignoreClick.current===event.taskId&&e.detail!==0){ignoreClick.current=null;return;}
        if(task){host('focus');e.currentTarget.focus({preventScroll:true});showDetails(task,e.currentTarget);}
        else notify(`${event.title} · ${clock(event.start)}–${clock(event.end)}. Edit this event in Calendar.`);
       }}><strong>{task?.done?'✓ ':''}{event.title}</strong>{event.end-event.start>=3600000&&<span>{clock(event.start)} – {clock(event.end)}</span>}</button>
       {task&&canEditTime(task)&&!busy&&<button type="button" className="planner-resize" aria-label={`Resize ${event.title}`} title="Drag to change duration" onPointerDown={e=>beginChange(e,task,'resize')}/>}
      </div>;
     })}
     {now>range.start&&now<range.end&&<div className="planner-now" style={{top:`${(now-range.start)/(range.end-range.start)*100}%`}}><i/></div>}
     {ghost&&<div className="planner-ghost" ref={ghostAnchor} data-selecting={ghost.selecting} style={{top:`${(ghost.start-range.start)/(range.end-range.start)*100}%`,height:`${(ghost.end-ghost.start)/(range.end-range.start)*100}%`}}>{!ghost.selecting&&<button type="button" className="planner-slot-add" aria-label={`Add task at ${clock(ghost.start)}`} title="Add task" onClick={()=>openCreation(ghost)}><Plus size={13}/></button>}</div>}
    </div>
   </div>
  </section>:<section className="task-checklist" aria-label="Task list">{renderTasks(showDetails)}</section>}
  {error&&<div className="planner-error" role="alert">{error}<button type="button" aria-label="Dismiss error" onClick={()=>setError('')}><X size={12}/></button></div>}
  {calendar&&creating&&<NewEventComposer slot={creating} timezone={timezone} root={root} anchor={()=>ghostAnchor.current} onCreate={createCalendarTask} onClose={closeCreation}/>}
  {current&&<EventDetails key={current.id} onSaveEvidence={onSaveEvidence} removalGuard={removalGuard} focusTitle={!calendar} task={current} now={now} busy={!!busy} root={root} constrainToPanel={calendar} anchor={()=>detailAnchor.current} onReserveHeight={(height:number)=>{if(!calendar)setEditorFloor(height);}} isTaskPresent={()=>latest.current.tasks.some((task:any)=>task.id===current.id)} onClose={closeDetails} onSave={saveDetails} onComplete={()=>onCompleteTask?.(current)} onUnlink={unlinkDetails} onColor={(color:string)=>taskSchedule(current)?.local?dispatch({type:'taskPlannedTime',id:current.id,time:{...current.plannedTime,color}}):dispatch({type:'taskCalendarColor',id:current.id,color})} onPriority={(priority:string)=>dispatch({type:'taskPriority',id:current.id,priority})}/>}
 </div>;
}

function EventDetails({task,now,busy,root,removalGuard,focusTitle=true,constrainToPanel=false,anchor,onReserveHeight,isTaskPresent,onClose,onSave,onUnlink,onColor,onPriority,onSaveEvidence,onComplete}:any){
 const schedule=taskScheduleForDay(task,now),link=schedule??(task.calendarLink?.missing?task.calendarLink:null);
 const timezone=campaignTime(task)?'Asia/Kolkata':undefined;
 const initial=()=>({title:task.title,start:schedule?inputTime(schedule.start,timezone):'',end:schedule?inputTime(schedule.end,timezone):''});
 const [draft,setDraft]=useState(initial),[confirm,setConfirm]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const titleInput=useRef<HTMLInputElement>(null);
 useLayoutEffect(()=>{if(focusTitle)titleInput.current?.focus();},[focusTitle]);
 const layer=useRef<HTMLDivElement>(null),draftRef=useRef(draft),saved=useRef(initial()),timer=useRef<ReturnType<typeof setTimeout>|null>(null),pending=useRef(false),queued=useRef(false),invalidated=useRef(false),mounted=useRef(true),latestDetails=useRef<any>(null),anchorRef=useRef(anchor);
 draftRef.current=draft;anchorRef.current=anchor;latestDetails.current={task,now,busy,onSave,isTaskPresent};
 useEffect(()=>{const next=initial(),previous=saved.current;saved.current=next;if(!pending.current&&draftRef.current.title===previous.title&&draftRef.current.start===previous.start&&draftRef.current.end===previous.end){draftRef.current=next;setDraft(next);}},[task.title,schedule?.start,schedule?.end]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);void commit(draftRef.current);};},[]);
 useLayoutEffect(()=>{
  const node=layer.current,workspace=root.current,target=anchorRef.current();if(!node||!workspace||!target)return;
  const measure=()=>{
   if(!node.isConnected||!target.isConnected)return;
   const a=target.getBoundingClientRect(),r=workspace.getBoundingClientRect(),shell=workspace.closest('.notch-layout')?.getBoundingClientRect()||{left:0,right:window.innerWidth,top:0,bottom:window.innerHeight},availableHeight=parseFloat(getComputedStyle(workspace).getPropertyValue('--screen-height'))||window.innerHeight;
   const heightLimit=constrainToPanel?Math.min(availableHeight,shell.bottom-shell.top):availableHeight;
   node.style.maxHeight=`${Math.max(100,heightLimit-24)}px`;
   const size=node.getBoundingClientRect();
   const position=anchoredPosition(a,size,{left:Math.max(0,shell.left),right:Math.min(window.innerWidth,shell.right),top:Math.max(0,shell.top),bottom:shell.top+heightLimit});
   onReserveHeight(Math.max(0,Math.ceil(position.top-r.top+size.height)));
   node.style.left=`${position.left-r.left}px`;node.style.top=`${position.top-r.top}px`;node.style.visibility='visible';
  };
  measure();const observer=new ResizeObserver(measure);observer.observe(node);observer.observe(target);observer.observe(workspace);
  window.addEventListener('resize',measure);window.addEventListener('scroll',measure,true);
  return()=>{observer.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('scroll',measure,true);};
 },[root,task.id,anchor,constrainToPanel]);
 const commit=async(values=draftRef.current,reportInvalid=false)=>{
  if(timer.current)clearTimeout(timer.current);timer.current=null;
  const current=latestDetails.current.task,schedule=taskScheduleForDay(current,latestDetails.current.now),timezone=campaignTime(current)?'Asia/Kolkata':undefined,result=eventDraftUpdate(values,saved.current,schedule?.start??latestDetails.current.now,latestDetails.current.isTaskPresent(),!!schedule,invalidated.current,timezone);
  if(!result){queued.current=false;if(mounted.current)setError('');return;}
  if(result.error){if(reportInvalid&&mounted.current)setError(result.error);return;}
  if(pending.current){queued.current=true;return;}
  pending.current=true;if(mounted.current){setSaving(true);setError('');}
  try{
   const response=await latestDetails.current.onSave(result);
   if(!response?.ok){if(mounted.current)setError(response?.error||'Calendar could not save this change. Try again.');return;}
   const next={title:response.title||result.title,start:response.slot?inputTime(response.slot.start,timezone):values.start,end:response.slot?inputTime(response.slot.end,timezone):values.end};
   saved.current=next;
   if(draftRef.current.title===values.title&&draftRef.current.start===values.start&&draftRef.current.end===values.end){draftRef.current=next;if(mounted.current)setDraft(next);}
  }catch(e:any){if(mounted.current)setError(e.message);}
  finally{pending.current=false;if(mounted.current)setSaving(false);if(queued.current){queued.current=false;timer.current=setTimeout(()=>{timer.current=null;void commit(draftRef.current);},100);}}
 };
 const invalidate=()=>{
  if(pending.current||latestDetails.current.busy)return false;
  invalidated.current=true;queued.current=false;if(timer.current)clearTimeout(timer.current);timer.current=null;return true;
 };
 useLayoutEffect(()=>{
  if(!removalGuard)return;
  const guard={invalidate,restore:()=>{invalidated.current=false;}};removalGuard.current=guard;
  return()=>{if(removalGuard.current===guard)removalGuard.current=null;};
 },[removalGuard,task.id]);
 const unlink=async()=>{
  if(!invalidate())return;
  try{const response=await onUnlink();if(!response?.ok){invalidated.current=false;if(mounted.current)setError(response?.error||'Calendar could not remove this time. Try again.');}}
  catch(e:any){invalidated.current=false;if(mounted.current)setError(e.message);}
 };
 const change=(patch:any,immediate=false)=>{
  const next={...draftRef.current,...patch};draftRef.current=next;setDraft(next);setError('');if(timer.current)clearTimeout(timer.current);
  if(immediate)void commit(next,true);else timer.current=setTimeout(()=>{timer.current=null;void commit(draftRef.current);},550);
 };
 const timeField=(field:'start'|'end',label:string)=><label className="event-time-label"><span>{label}</span><div className="event-time-input"><input type="time" step="900" aria-label={label} value={draft[field]} onChange={e=>change({[field]:e.target.value})} onBlur={()=>void commit(draftRef.current,true)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void commit(draftRef.current,true);}}}/><span className="event-time-steppers"><button type="button" aria-label={`${label} 15 minutes later`} disabled={busy||saving} onPointerDown={e=>e.preventDefault()} onClick={()=>change({[field]:stepEventTime(draftRef.current[field]||(field==='start'?'09:00':'09:30'),15,field==='end')},true)}><ChevronUp size={11}/></button><button type="button" aria-label={`${label} 15 minutes earlier`} disabled={busy||saving} onPointerDown={e=>e.preventDefault()} onClick={()=>change({[field]:stepEventTime(draftRef.current[field]||(field==='start'?'09:00':'09:30'),-15,field==='end')},true)}><ChevronDown size={11}/></button></span></div></label>;
 return <div className="planner-popover" ref={layer} style={{visibility:'hidden'}} role="dialog" aria-label="Edit task" onPointerDown={e=>e.stopPropagation()}>
  <header><Checkbox checked={task.done} onCheckedChange={onComplete} aria-label={`${task.done?'Reopen':'Complete'} ${task.title}`}/><label className="event-title-field"><span className="sr-only">Task name</span><input ref={titleInput} autoFocus={focusTitle} aria-label="Task name" maxLength={500} value={draft.title} onChange={e=>change({title:e.target.value})} onBlur={()=>void commit(draftRef.current,true)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void commit(draftRef.current,true);}}}/></label><button onClick={()=>{void commit(draftRef.current,true);onClose();}} aria-label="Close event details"><X size={14}/></button></header>
  {link?.missing?<p>This event is no longer available. Unlink it to schedule again.</p>:<div className="event-time-fields">{timeField('start','Starts')}{timeField('end','Ends')}</div>}
  <TaskPriorityChoices priority={task.priority||'medium'} onChange={onPriority}/>
  {task.campaign?.campaign_id==='november-2026'&&onSaveEvidence&&<CampaignEvidence key={task.id} task={task} onSave={onSaveEvidence}/>}
  <div className="event-save-status" role="status">{saving||busy?'Saving…':error?<span role="alert">{error}</span>:null}</div>
  {link&&<><p className="event-color-label">Block color in Panda</p><div className="event-colors">{plannerColors.map(color=><button key={color} style={{background:color}} aria-label={`Use ${color} color`} aria-pressed={(link.color||plannerColors[0])===color} onClick={()=>onColor(color)}/>)}</div>{confirm?<div className="event-unlink-confirm"><p>{link.local?'Remove this planned time? Your task stays here.':'Remove this event from Calendar? Your task stays here.'}</p><Button variant="ghost" size="sm" disabled={busy||saving} onClick={()=>setConfirm(false)}>{link.local?'Keep time':'Keep event'}</Button><Button variant="secondary" size="sm" disabled={busy||saving} onClick={unlink}>{link.local?'Remove time':'Remove event'}</Button></div>:<Button variant="ghost" size="sm" disabled={busy||saving} onClick={()=>link.missing?void unlink():setConfirm(true)}><Unlink size={12}/> Unlink time</Button>}</>}
 </div>;
}
