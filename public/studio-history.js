export function createHistory(limit=30){
 let previous=[],next=[]
 return {
  get canUndo(){return previous.length>0},
  get canRedo(){return next.length>0},
  push(value){previous.push(structuredClone(value));if(previous.length>limit)previous.shift();next=[]},
  undo(value){if(!previous.length)return null;next.push(structuredClone(value));return previous.pop()},
  redo(value){if(!next.length)return null;previous.push(structuredClone(value));return next.pop()},
  clear(){previous=[];next=[]}
 }
}
