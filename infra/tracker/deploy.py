"""Build and deploy with the personal AWS CLI profile. Secrets stay outside Git."""
from pathlib import Path
import json, secrets, os, hashlib, subprocess, sys
os.umask(0o077)
root=Path(__file__).resolve().parent
cli=os.environ.get('AWS_BIN','aws')
private=Path(sys.argv[1]).resolve()
private.mkdir(mode=0o700,exist_ok=True)
def secret(name):
    p=private/name
    if not p.exists(): p.write_text(secrets.token_urlsafe(32))
    return hashlib.sha256(p.read_text().strip().encode()).hexdigest()
def aws(*args):
    subprocess.run([cli,'--profile','personal','--region','us-east-1',*args],check=True)
def res(t,**props):return dict(Type='AWS::'+t,Properties=props)
def attr(key):return {'Fn::GetAtt':[key,'Arn']}
def ref(key):return {'Ref':key}
r={}
r['Store']=res('DynamoDB::Table',TableName='yg-tracker',BillingMode='PAY_PER_REQUEST',AttributeDefinitions=[dict(AttributeName='id',AttributeType='S')],KeySchema=[dict(AttributeName='id',KeyType='HASH')],SSESpecification=dict(SSEEnabled=True))
r['Store']['DeletionPolicy']='Retain'
r['Role']=res('IAM::Role',AssumeRolePolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Principal=dict(Service='lambda.amazonaws.com'),Action='sts:AssumeRole')]),Policies=[dict(PolicyName='TrackerRecords',PolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Action=['dynamodb:GetItem','dynamodb:PutItem','dynamodb:UpdateItem'],Resource=attr('Store'))]))])
source=(root/'index.mjs').read_text().splitlines()
code='const {DynamoDBClient,GetItemCommand,PutItemCommand,UpdateItemCommand}=require("@aws-sdk/client-dynamodb");\nconst {createHash,createPublicKey,verify,scryptSync,timingSafeEqual,randomBytes}=require("node:crypto");\n'+'\n'.join(source[2:]).replace('export async function handler','exports.handler=async function')
r['Handler']=res('Lambda::Function',FunctionName='yg-tracker',Runtime='nodejs22.x',Handler='index.handler',Role=attr('Role'),Code=dict(ZipFile=code),MemorySize=256,Timeout=12,Environment=dict(Variables=dict(PAIR_HASH=secret('pair.txt'),SYNC_HASH=(private/'sync-verifier').read_text().strip() if (private/'sync-verifier').exists() else secret('sync.txt'))))
r['Api']=res('ApiGatewayV2::Api',Name='yg-tracker',ProtocolType='HTTP',CorsConfiguration=dict(AllowOrigins=['https://www.yatishgautam.com'],AllowMethods=['POST'],AllowHeaders=['content-type'],MaxAge=600))
r['Backend']=res('ApiGatewayV2::Integration',ApiId=ref('Api'),IntegrationType='AWS_PROXY',IntegrationUri=attr('Handler'),PayloadFormatVersion='2.0')
r['Route']=res('ApiGatewayV2::Route',ApiId=ref('Api'),RouteKey='POST /tracker',Target={'Fn::Join':['',['integrations/',ref('Backend')]]})
r['Stage']=res('ApiGatewayV2::Stage',ApiId=ref('Api'),StageName='$default',AutoDeploy=True,DefaultRouteSettings=dict(ThrottlingBurstLimit=8,ThrottlingRateLimit=2))
r['Invoke']=res('Lambda::Permission',Action='lambda:InvokeFunction',FunctionName=ref('Handler'),Principal='apigateway.amazonaws.com',SourceArn={'Fn::Sub':'arn:aws:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/POST/tracker'})
template=private/'stack.json'
template.write_text(json.dumps(dict(Resources=r,Outputs=dict(Endpoint=dict(Value={'Fn::GetAtt':['Api','ApiEndpoint']})))))
aws('cloudformation','deploy','--stack-name','yg-tracker','--template-file',str(template),'--capabilities','CAPABILITY_IAM','--no-fail-on-empty-changeset')
aws('cloudformation','describe-stacks','--stack-name','yg-tracker','--query','Stacks[0].Outputs[0].OutputValue','--output','text')
