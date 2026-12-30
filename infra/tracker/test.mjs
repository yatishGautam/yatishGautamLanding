import {readFileSync} from 'node:fs'
import {createHash,webcrypto} from 'node:crypto'
import assert from 'node:assert/strict'
const src=readFileSync(new URL('index.mjs',import.meta.url),'utf8').split('\n').slice(1).join('\n')
const mock=`
const items={}
class GetItemCommand{constructor(x){Object.assign(this,x)}}
class PutItemCommand extends GetItemCommand{}
class UpdateItemCommand extends GetItemCommand{}
class DynamoDBClient{
 async send(q){
 const fail=()=>{throw Object.assign(new Error(),{name:'ConditionalCheckFailedException'})}
 if(q.Item){const k=q.Item.id.S;if(q.ConditionExpression&&items[k])fail();items[k]=q.Item;return}
 const Item=items[q.Key.id.S]
 if(q instanceof UpdateItemCommand){const t=q.ExpressionAttributeValues[':t'];if(Item.lastRead?.N>=t.N)fail();Item.lastRead=t}
 return {Item}
 }}
`
const {handler}=await import('data:text/javascript;base64,'+Buffer.from(mock+src).toString('base64'))
const digest=v=>createHash('sha256').update(v).digest('hex')
process.env.PAIR_HASH=digest('demo')
process.env.SYNC_HASH=digest('sample')
const run=(body,token)=>handler({requestContext:{http:{method:'POST'}},body:JSON.stringify(body),headers:{'x-tracker-sync':token}})
const {subtle}=webcrypto
const key=await subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
const pub=await subtle.exportKey('jwk',key.publicKey),pw='example-only-password'
const pair={op:'pair',pub,pw,code:'demo'}
assert.equal((await run(pair)).statusCode,200)
assert.equal((await run(pair)).statusCode,409)
const data={currency:'CAD',rows:[],balances:[],cash:[],budgets:[],goals:[],summary:[],funds:[]}
assert.equal((await run({op:'sync',data},'sample')).statusCode,200)
const stamp=Date.now()
const signature=Buffer.from(await subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,Buffer.from('yg-tracker:read:'+stamp))).toString('base64')
const read={op:'read',pw,stamp,signature}
assert.equal((await run({...read,pw:pw+'x'})).statusCode,403)
assert.deepEqual(JSON.parse((await run(read)).body).data,data)
assert.equal((await run(read)).statusCode,409)
console.log('Mock pairing, sync, password, signed read and replay checks passed.')
