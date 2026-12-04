import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {build} from 'esbuild';

// Exercise the real App row JSX without starting persistence, native APIs or timers.
// AST extraction keeps this fixture independent of formatting and surrounding App hooks.
const appPath=new URL('../src/App.tsx',import.meta.url);
const source=await readFile(appPath,'utf8'),ast=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const renderers=new Map();
function visit(node){
 if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&['taskMeta','row'].includes(node.name.text)&&node.initializer)renderers.set(node.name.text,node.initializer.getText(ast));
 ts.forEachChild(node,visit);
}
visit(ast);assert.equal(renderers.size,2,'The fixture must exercise App’s actual taskMeta and row renderers');
const bundled=await build({stdin:{contents:`
 import {TaskPriority} from './src/components/TaskPriority';
 import {taskScheduleForDay} from './src/task-schedule.mjs';
 const motion={div:'task-row'},Checkbox='checkbox',InlineTaskName='task-name-input',X='delete-icon',Pencil='edit-icon',Clock3='clock-icon';
 export const renderPriority=props=>TaskPriority(props);
 export function renderLinkedRow(task,now,openDetails){
  const dispatch=()=>{},complete=()=>{},remove=()=>{},setDrag=()=>{},renameTask=()=>{},setRenamingTask=()=>{};
  const renamingTask=null,drag=null,s={tasks:[task]},clock=()=> '9:00 AM';
  const taskMeta=${renderers.get('taskMeta')};
  const row=${renderers.get('row')};
  return row(task,openDetails);
 }`,sourcefile:'task-row-fixture.tsx',loader:'tsx',resolveDir:new URL('..',import.meta.url).pathname},bundle:true,write:false,platform:'node',format:'esm',jsx:'automatic',plugins:[{
 name:'composition-jsx',setup(builder){
  builder.onResolve({filter:/^react\/jsx-runtime$/},()=>({path:'jsx-runtime',namespace:'fixture'}));
  builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const Fragment="fragment";export const jsx=(type,props,key)=>({type,props,key:key??null});export const jsxs=jsx;'}));
  builder.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));
 }
}]});
const {renderLinkedRow,renderPriority}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const today=new Date(2026,9,22,12).getTime();
const task={id:'linked-task',title:'Prepare a portfolio presentation with a long descriptive task title',priority:'medium',done:false,calendarLink:{start:today,end:today+3600000,missing:false}};
function find(node,className,path=[]){
 if(!node||typeof node!=='object')return null;
 if(node.props?.className?.split(' ').includes(className))return {node,path};
 const children=node.props?.children;
 for(const [index,child] of (Array.isArray(children)?children:[children]).entries()){
  const result=find(child,className,[...path,index]);if(result)return result;
 }
 return null;
}

test('the checklist time control opens task details and omits yesterday’s time',()=>{
 const calls=[],anchor={id:'button'},openDetails=(...args)=>calls.push(args);
 const row=renderLinkedRow(task,today,openDetails),timing=find(row,'task-scheduled-time').node;
 assert.equal(row.key,task.id);
 assert.equal(timing.type,'button');assert.match(timing.props['aria-label'],/Change time/);
 timing.props.onClick({currentTarget:anchor});
 assert.deepEqual(calls,[[task,anchor]]);
 const carried=find(renderLinkedRow(task,today+86400000,openDetails),'task-scheduled-time').node;
 assert.match(carried.props['aria-label'],/Set time/);assert.equal(carried.props.children.type,'clock-icon');
});

test('list priority remains anchored beside the delete and rename actions',()=>{
 const row=renderLinkedRow(task,today,()=>{}),priority=find(row,'task-row-priority'),metadata=find(row,'task-meta'),actions=find(row,'row-actions');
 assert.ok(priority);
 assert.equal(priority.path.length,1,'The control is anchored directly to the task row');
 assert.equal(find(metadata.node,'task-row-priority'),null);
 assert.equal(find(actions.node,'task-row-priority'),null);
 assert.match(actions.node.props.children[0].props['aria-label'],/^Delete /);
 assert.match(actions.node.props.children[1].props['aria-label'],/^Edit /);
});

test('clicking the actual priority control changes its value without bubbling into calendar navigation',()=>{
 for(const [priority,next] of [['low','medium'],['medium','high'],['high','low']]){
  const changes=[];let stopped=false;
  const control=renderPriority({priority,onChange:value=>changes.push(value)});
  control.props.onClick({stopPropagation(){stopped=true;}});
  assert.equal(stopped,true);assert.deepEqual(changes,[next]);
 }
});
