const fs = require('fs'), vm = require('vm'), assert = require('assert');
const path = require('path');
const load = name => fs.readFileSync(path.join(__dirname,'..','chrome',name),'utf8');
const event = () => ({addListener(fn){this.fn=fn}});
const port = {onMessage:event(),onDisconnect:event(),postMessage(value){this.reply=value}};
const context = vm.createContext({importScripts:name=>vm.runInContext(load(name),context),
  chrome:{runtime:{connectNative:()=>port,onInstalled:event(),onStartup:event()},
    alarms:{onAlarm:event()},action:{onClicked:event()},
    tabs:{query:async()=>[{id:77}]},
    scripting:{executeScript:async opts=>{
      assert.strictEqual(opts.target.tabId,77);
      assert.strictEqual(opts.world,'MAIN');
      assert.strictEqual(opts.func.name,'readPlayer');
      return [{result:{title:'Example'}}];
    }}}});
vm.runInContext(load('worker.js'),context);
(async()=>{
  await port.onMessage.fn({seq:1,list:true});
  assert.strictEqual(port.reply.result[0],77);
  await port.onMessage.fn({seq:2,tab:77,action:{command:'state'}});
  assert.strictEqual(port.reply.result.title,'Example');
  await port.onMessage.fn({seq:3,tab:88,action:{command:'state'}});
  assert.strictEqual(port.reply.result,null);
  console.log('Chrome worker fixtures passed');
})().catch(error=>{console.error(error);process.exitCode=1});
