/** Small helpers shared by the step-by-step windows. */
export function stepList(steps,current){
  const index=steps.findIndex(s=>s.id===current);
  return {steps:steps.map((s,i)=>({...s,number:i+1,active:s.id===current,done:i<index})),
    previous:steps[index-1]?.id??"",next:steps[index+1]?.id??"",nextLabel:steps[index+1]?.label??""};
}
/** Re-render without moving the scroll position or losing the focused field. */
export async function renderInPlace(app,{top=false}={}){
  const pane=app.element?.querySelector(".hqr-scroll"),scroll=top?0:pane?.scrollTop??0;
  const side=app.element?.querySelector(".hqr-side")?.scrollTop??0;
  await app.render();
  const next=app.element?.querySelector(".hqr-scroll");
  if(next)next.scrollTop=scroll;
  const nextSide=app.element?.querySelector(".hqr-side");
  if(nextSide)nextSide.scrollTop=side;
}
/** Resolve a dropped Item (or Active Effect) from the World or a Compendium. */
export async function droppedDocument(event,types=["Item"]){
  let data=foundry.applications.ux.TextEditor?.implementation?.getDragEventData?.(event);
  if(!data?.type){try{data=JSON.parse(event.dataTransfer.getData("text/plain"));}catch{data=null;}}
  if(!data||!types.includes(data.type))throw new Error(`Drop ${types.map(t=>t==="ActiveEffect"?"an Active Effect":"an Item").join(" or ")} from the World or a Compendium.`);
  const uuid=data.uuid??(data.pack&&data.id?`Compendium.${data.pack}.${data.type}.${data.id}`:data.id?`${data.type}.${data.id}`:null);
  const source=uuid?await fromUuid(uuid):null;
  if(!types.includes(source?.documentName))throw new Error("Unable to resolve the dropped document.");
  return source;
}
export function bindDropZones(root,selector,handler){
  for(const zone of root.querySelectorAll(selector)){
    zone.addEventListener("dragover",event=>{event.preventDefault();zone.classList.add("dragover");});
    zone.addEventListener("dragleave",event=>{if(!zone.contains(event.relatedTarget))zone.classList.remove("dragover");});
    zone.addEventListener("drop",event=>{
      event.preventDefault();event.stopPropagation();zone.classList.remove("dragover");
      void handler(event,zone);
    });
  }
}
export function pickImage(current,callback){
  const Picker=foundry.applications.apps.FilePicker?.implementation??foundry.applications.apps.FilePicker;
  new Picker({type:"image",current,callback}).render({force:true});
}
