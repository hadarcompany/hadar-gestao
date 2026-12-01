from pathlib import Path
import json,sys,urllib.request,fcntl
name=sys.argv[1]
if name not in ('hadar','insidermidia'):raise SystemExit(2)
with open('/run/lock/hadar-workflows-'+name+'.lock','w') as lock:
 try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:raise SystemExit(0)
 config=json.loads(Path('/opt/hadar-gestao/operations/workflows/config/'+name+'.json').read_text())
 request=urllib.request.Request(config['url'],data=b'{}',method='POST',headers={'Authorization':'Bearer '+config['secret'],'Content-Type':'application/json'})
 try:
  with urllib.request.urlopen(request,timeout=115) as response:result=json.load(response)
  assert type(result.get('generated')) is int and type(result.get('reminders')) is int
  print(json.dumps({'instance':name,'status':'ok',**result}))
 except Exception as error:
  print(json.dumps({'instance':name,'status':'failed','errorClass':type(error).__name__}));raise SystemExit(1)
