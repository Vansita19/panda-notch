import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,dayKey,initialState,reduce,restore,taskProgress,visibleTasks} from '../src/model.mjs';
import {taskSchedule,taskScheduleForDay} from '../src/task-schedule.mjs';
const now=new Date(2026,9,4,12).getTime();
test('task progress counts today’s completed tasks and unfinished carry-over',()=>{
 const tasks=Array.from({length:6},(_,i)=>({id:String(i),done:i<2,completedDay:i<2?dayKey(now):null}));
 assert.deepEqual(taskProgress({tasks},now),{done:2,total:6});
 assert.deepEqual(taskProgress({tasks},now+86400000),{done:0,total:4});
 tasks[1].done=false;assert.deepEqual(taskProgress({tasks},now),{done:1,total:6});
});
test('empty and all-complete progress remain valid',()=>{
 assert.deepEqual(taskProgress({tasks:[]},now),{done:0,total:0});
 assert.deepEqual(taskProgress({tasks:[{done:true,completedDay:dayKey(now)}]},now),{done:1,total:1});
});

test('a fresh native calendar is empty and only unfinished tasks carry over once with no new slot',()=>{
 const yesterday=new Date(2026,11,3,12).getTime(),today=new Date(2026,11,4,12).getTime();
 const fresh=initialState(yesterday,{sample:false});
 assert.deepEqual(fresh.tasks,[]);
 assert.deepEqual(fresh.events,[]);
 assert.equal(fresh.calendar.mode,'off');
 let state=reduce(fresh,{type:'add',title:'Pending'},yesterday);
 state=reduce(state,{type:'add',title:'Finished'},yesterday);
 const [pending,finished]=state.tasks;
 const time={start:yesterday+60_000,end:yesterday+3_600_000,timezone:'local'};
 state=reduce(state,{type:'taskPlannedTime',id:pending.id,time},yesterday);
 state=reduce(state,{type:'toggle',id:finished.id},yesterday);
 assert.deepEqual(taskScheduleForDay(state.tasks[0],yesterday),{...time,local:true});
 state=restore(advance(state,today),today);
 state=advance(state,today+60_000);
 assert.deepEqual(visibleTasks(state,today).map(task=>task.id),[pending.id]);
 assert.equal(state.tasks.length,2);
 assert.deepEqual(taskProgress(state,today),{done:0,total:1});
 assert.equal(taskScheduleForDay(state.tasks[0],today),null);
 assert.deepEqual(taskSchedule(state.tasks[0]),{...time,local:true});
 assert.deepEqual(state.taskHistory[dayKey(yesterday)],{done:1,total:2});
});

test('a linked block crossing midnight appears on both days, while a slot ending at midnight does not carry a time',()=>{
 const midnight=+new Date(2026,11,4),start=midnight-30*60_000;
 const task={calendarLink:{eventId:'work-block',calendarId:'work',start,end:midnight+30*60_000}};
 assert.ok(taskScheduleForDay(task,start));
 assert.ok(taskScheduleForDay(task,midnight));
 task.calendarLink.end=midnight;
 assert.equal(taskScheduleForDay(task,midnight),null);
});
