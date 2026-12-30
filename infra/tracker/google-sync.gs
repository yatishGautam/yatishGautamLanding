function enableSync(){
  const props=PropertiesService.getScriptProperties();
  if(!props.getProperty('syncToken'))props.setProperty('syncToken',Utilities.getUuid()+Utilities.getUuid());
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,props.getProperty('syncToken'));
  console.log('Verifier '+bytes.map(b=>('0'+(b&255).toString(16)).slice(-2)).join(''));
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='pushTracker_')){
    ScriptApp.newTrigger('pushTracker_').timeBased().everyMinutes(5).create();
  }
}
function pushTracker_(){
  const key=PropertiesService.getScriptProperties().getProperty('syncToken');
  if(!key)throw new Error('Sync is not configured');
  const response=UrlFetchApp.fetch('https://7ohwossu43.execute-api.us-east-1.amazonaws.com/tracker',{
    method:'post',contentType:'application/json',headers:{'x-tracker-sync':key},
    followRedirects:false,muteHttpExceptions:true,payload:JSON.stringify({op:'sync',data:readWeek()})
  });
  if(response.getResponseCode()!==200)throw new Error('Tracker upload failed: '+response.getResponseCode());
}
const bookId=PropertiesService.getScriptProperties().getProperty('spreadsheetId');
function readWeek(){
  const ranges = ['Dashboard!C6','Transactions!A2:G','Budget!A2:C','Dashboard!C9:F9','Goals!B2:D4','Plan!B24:B30','Funds!A2:H61','Dashboard!K10:K13'];
  const data = Sheets.Spreadsheets.Values.batchGet(bookId,{ranges:ranges,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'}).valueRanges.map(r=>r.values||[]);
  return {currency:(data[0][0]||[])[0]||'', rows:data[1].filter(r=>r.length).map(r=>[r[0],r[2],r[3],r[4],r[5],r[6]]), budgets:data[2], balances:data[3][0]||[],goals:data[4],summary:data[5],funds:data[6],cash:data[7]};
}
function syncNow(){pushTracker_()}
