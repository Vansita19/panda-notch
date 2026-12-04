const validTime=time=>time&&Number.isFinite(time.start)&&Number.isFinite(time.end)&&time.end>time.start&&time.end-time.start<=86400000;

/** Read a task's displayed time without inventing a Calendar link or changing the task. */
export function taskSchedule(task){
 const link=task?.calendarLink;
 if(link&&!link.missing&&validTime(link))return {...link,local:false};
 const time=task?.plannedTime;
 if(!validTime(time)||!['local','Asia/Kolkata'].includes(time.timezone))return null;
 return {start:time.start,end:time.end,timezone:time.timezone,...(time.color?{color:time.color}:{}),local:true};
}

/** Carry-over tasks keep their identity and historical slot. Show that slot
 * beside the task only on days the slot actually overlaps. */
export function taskScheduleForDay(task,now=Date.now()){
 const time=taskSchedule(task);
 if(!time)return null;
 let start,end;
 if(time.local&&time.timezone==='Asia/Kolkata'){
  const offset=19_800_000,date=new Date(Number(now)+offset);
  date.setUTCHours(0,0,0,0);
  start=+date-offset;
  end=start+86_400_000;
 }else{
  const date=new Date(now);
  date.setHours(0,0,0,0);
  start=+date;
  date.setDate(date.getDate()+1);
  end=+date;
 }
 return time.start<end&&time.end>start?time:null;
}
