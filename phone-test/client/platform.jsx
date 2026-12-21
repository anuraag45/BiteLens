import React,{useEffect,useRef,useState} from 'react'
import {View} from 'react-native-web'
import {CircleAlert,CheckCircle,Info,X,ScanBarcode} from 'lucide-react'
import {normalize,canonical,lookup} from './lookup.mjs'
import * as Secure from './store.js'
export * from 'react-native-web'
export const SafeAreaProvider=({children})=><View style={{flex:1}}>{children}<Confirmation/></View>,SafeAreaView=View
export const Alert={alert(title,desc,actions){
 window.dispatchEvent(new CustomEvent('bite-dialog',{detail:{title,desc,actions}}))
}}
function Confirmation(){
 const [item,set]=useState(null)
 const ref=useRef()
 useEffect(()=>{const listen=e=>set(e.detail);window.addEventListener('bite-dialog',listen);return()=>window.removeEventListener('bite-dialog',listen)},[])
 useEffect(()=>{if(item)ref.current.showModal()},[item])
 if(!item)return null
 return <dialog ref={ref} aria-labelledby="confirm-title" onCancel={()=>set(null)}><strong id="confirm-title">{item.title}</strong><p>{item.desc}</p>
 <div className="actions">{(item.actions||[{text:'Close'}]).map((a,i)=><button className={i?'danger':''} key={i} onClick={()=>{set(null);a.onPress?.()}}>{a.text}</button>)}</div></dialog>
}
export function Notice({message,clear,action,actionTitle}){
 if(!message)return null
 const kind=/^(Saved on this phone|Camera|Open Food Facts|Saved label|Package label)/.test(message)?'info':/^(Check-in saved|Targets saved|Meal saved|Recipe saved|Synced|Meal removed|Recipe deleted)/.test(message)?'success':'error'
 const Icon={info:Info,error:CircleAlert,success:CheckCircle}[kind]
 return <div role={kind==='error'?'alert':'status'} className={'notice '+kind}><Icon size={21}/><div>{message}
 {action&&<div><button onClick={action}>{actionTitle}</button></div>}</div>
 {clear&&<button aria-label="Dismiss message" className="dismiss" onClick={clear}><X size={18}/></button>}</div>
}
export function ScanPanel({owner,packages,catalog,open}){
 const [code,setCode]=useState(''),[problem,setProblem]=useState(''),[busy,setBusy]=useState(false),[valid,setValid]=useState('')
 const token=useRef(0),controller=useRef()
 function reset(value){
  ++token.current;controller.current?.abort();setCode(value);setProblem('');setValid('');setBusy(false)
 }
 async function find(raw){
  reset(raw)
  const seq=token.current
  const abort=new AbortController()
  controller.current=abort
  const timeout=setTimeout(()=>abort.abort(),15500)
  try{
   const digits=normalize(raw)
   setValid(digits);setCode(digits);setBusy(true)
   const key=canonical(digits)
   const stored=await Secure.getItemAsync('label.'+owner+'.'+key)
   if(seq!==token.current)return
   if(stored)return open(JSON.parse(stored),key,'Saved label on this phone')
   const bundled=packages.find(p=>canonical(p.barcode)===key)
   if(bundled)return open({...bundled,grams:100,baseGrams:100},key,'Package label · Built-in example')
   const local=catalog.find(p=>canonical(p.barcode)===key)
   if(local&&/^\d+g$/.test(local.servingSize)){
    const grams=parseFloat(local.servingSize)
    return open({...local,grams,baseGrams:grams},key,'Package label · Built-in example')
   }
   const found=await lookup(digits,abort.signal)
   if(seq!==token.current)return
   if(!found){setProblem('No listing for '+digits+'. Add the label once to recognise it on this phone.');return}
   open(found,key,'Open Food Facts · '+(found.liquid?'Values per ml need manual conversion to grams.':found.calories==null?'Energy is missing. Enter it from the package.':'Verify the values against your package.'))
  }catch(e){
   if(seq===token.current)setProblem(e.name==='AbortError'?'The search timed out. Try again or add the label yourself.':e instanceof TypeError||e instanceof SyntaxError?'Couldn’t read the product database. Check your connection and try again.':e.message)
  }finally{clearTimeout(timeout);if(seq===token.current)setBusy(false)}
 }
 useEffect(()=>{
  const listen=({detail})=>{
   if(detail==='cancelled'){document.getElementById('digits')?.focus();return}
   if(detail==='denied')return setProblem('Camera access is off. Open Settings → Apps → BiteLens Test → Permissions → Camera and allow access, or type the digits below.')
   if(detail==='unavailable')return setProblem('Close other camera apps and try again, or type the digits below.')
   find(detail)
  }
  window.addEventListener('biteScan',listen)
  return()=>{++token.current;controller.current?.abort();window.removeEventListener('biteScan',listen)}
 },[])
 return <section className="scan"><h2>Scan a barcode</h2>
 <button className="primary" onClick={()=>{reset(code);if(window.BiteScanner)window.BiteScanner.start();else setProblem('Open the installed Android app to use the camera, or type the digits below.')}}><ScanBarcode/>Open camera</button>
 <p>Keep the full barcode in view. Only the digits are used for product lookup.</p>
 <form onSubmit={e=>{e.preventDefault();find(code)}}>
 <label htmlFor="digits">Barcode digits</label>
 <input id="digits" autoComplete="off" inputMode="numeric" placeholder="Numbers under the bars" value={code} onChange={e=>reset(e.target.value)}/>
 <button disabled={busy}>{busy?'Looking up product…':problem&&valid?'Try again':'Find product'}</button>
 </form>
 <Notice message={problem} clear={()=>setProblem('')}/>
 {problem&&<button onClick={()=>open({},valid?canonical(valid):'',valid?'Package label · Saved for this account on this phone after logging.':'')}>Enter label manually</button>}
 <small>Unknown barcodes are sent to Open Food Facts. Your photos and account details stay out of the lookup.</small></section>
}
