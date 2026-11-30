export const orderedRows=rows=>[...rows].sort((a,b)=>Number(a.position)-Number(b.position)||Number(a.id)-Number(b.id));
export function moveRow(ids,source,target,after=false){
 if(source===target)return [...ids];
 if(!ids.includes(source)||!ids.includes(target))throw Error('학생 행을 다시 확인해주세요.');
 const next=ids.filter(id=>id!==source),index=next.indexOf(target)+(after?1:0);next.splice(index,0,source);return next;
}
