import {DynamoDBClient,GetItemCommand,PutItemCommand,UpdateItemCommand} from '@aws-sdk/client-dynamodb'
import {createHash,createPublicKey,verify,scryptSync,timingSafeEqual,randomBytes} from 'node:crypto'
const db=new DynamoDBClient({}), TableName='yg-tracker'
const S=v=>({S:v}),key=id=>({id:S(id)})
const get=async id=>(await db.send(new GetItemCommand({TableName,Key:key(id),ConsistentRead:true}))).Item
const put=async (Item,condition)=>db.send(new PutItemCommand({TableName,Item,ConditionExpression:condition}))
const same=(a,b)=>a.length===b.length&&timingSafeEqual(a,b)
const secret=(v,hash)=>typeof v==='string' && same(createHash('sha256').update(v).digest(),Buffer.from(hash,'hex'))
const hash=(pw,salt)=>scryptSync(pw,salt,32)
const reply=(statusCode,data={})=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'},body:JSON.stringify(data)})
export async function handler(event){
 try{
  if(event.requestContext.http.method!=='POST'||!event.body||event.body.length>380000)return reply(400)
  const body=JSON.parse(event.body),{op,pw,stamp,signature}=body
  if(op==='sync'){
   if(!secret(event.headers['x-tracker-sync'],process.env.SYNC_HASH))return reply(403)
   const v=body.data
   if(!v||v.currency!=='CAD'||!['rows','budgets','balances','goals','summary','funds','cash'].every(k=>Array.isArray(v[k])))return reply(422)
   const payload=JSON.stringify(v)
   if(Buffer.byteLength(payload)>375000)return reply(413)
   await put({...key('data'),payload:S(payload),updated:S(new Date().toISOString())})
   return reply(200,{ok:true})
  }
  if(typeof pw!=='string'||pw.length<12||pw.length>160)return reply(403)
  if(op==='pair'){
   if(!secret(body.code,process.env.PAIR_HASH))return reply(403)
   const pub=createPublicKey({format:'jwk',key:body.pub})
   if(pub.asymmetricKeyType!=='ec'||pub.asymmetricKeyDetails.namedCurve!=='prime256v1')return reply(403)
   const salt=randomBytes(24).toString('hex')
   await put({...key('phone'),pub:S(JSON.stringify(pub.export({format:'jwk'}))),salt:S(salt),passwordHash:S(hash(pw,salt).toString('hex'))},'attribute_not_exists(id)')
   return reply(200,{paired:true})
  }
  if(op!=='read'||!Number.isSafeInteger(stamp)||Math.abs(Date.now()-stamp)>90000)return reply(403)
  const phone=await get('phone')
  if(!phone)return reply(403)
  const pub=createPublicKey({format:'jwk',key:JSON.parse(phone.pub.S)})
  if(!verify('sha256',Buffer.from('yg-tracker:read:'+stamp),{key:pub,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64')))return reply(403)
  if(!same(hash(pw,phone.salt.S),Buffer.from(phone.passwordHash.S,'hex')))return reply(403)
  await db.send(new UpdateItemCommand({TableName,Key:key('phone'),UpdateExpression:'SET lastRead = :t',ConditionExpression:'pub = :p AND (attribute_not_exists(lastRead) OR lastRead < :t)',ExpressionAttributeValues:{':t':{N:String(stamp)},':p':phone.pub}}))
  const item=await get('data')
  return item?reply(200,{data:JSON.parse(item.payload.S),updated:item.updated.S}):reply(200,{waiting:true})
 }catch(e){
  if(e.name==='ConditionalCheckFailedException')return reply(409)
  return reply(e instanceof SyntaxError||e instanceof TypeError?400:500)
 }
}
