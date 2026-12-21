export function normalize(raw){
 const code=raw.replace(/[\s-]/g,'')
 if(!code)throw Error('Enter the digits printed under the barcode or tap Open camera.')
 if(!/^(\d{8}|\d{12,14})$/.test(code))throw Error('Use 8, 12, 13 or 14 digits. Keep any zeros at the start.')
 const sum=Array.from(code).reverse().reduce((n,x,i)=>n+Number(x)*(i%2?3:1),0)
 if(sum%10||/^0+$/.test(code))throw Error('The check digit doesn’t match. Check the numbers or scan again.')
 return code
}
export const canonical=code=>code.padStart(14,'0')
function number(x,max){
 if(x==null||String(x).trim()===''||!Number.isFinite(+x)||+x<0||+x>max)return null
 return +x
}
export async function lookup(code,signal){
 const res=await fetch('/product/'+code,{signal,credentials:'omit',cache:'no-store'})
 if(res.status===404)return null
 if(res.status===429)throw Error('Too many product searches. Wait a minute or enter the label yourself.')
 if(!res.ok)throw Error('The product database is unreachable. Check your connection or add the label manually.')
 const data=await res.json()
 if(data.status===0)return null
 const p=data.product
 if(!p || canonical(String(p.code??data.code))!==canonical(code))throw Error('The database returned a different code. Check the package before adding it.')
 const n=p.nutriments??{}
 const kj=number(n['energy-kj_100g'],4184)
 const calories=number(n['energy-kcal_100g'],1000)??(kj==null?null:Math.round(kj/4.184))
 const name=String(p.product_name||'').trim().slice(0,120)
 const liquid=/100\s*ml/i.test(p.nutrition_data_per||'')
 return {name,grams:100,baseGrams:100,calories:liquid?null:calories,protein:liquid?null:number(n.proteins_100g,100),carbs:liquid?null:number(n.carbohydrates_100g,100),fat:liquid?null:number(n.fat_100g,100),liquid}
}
