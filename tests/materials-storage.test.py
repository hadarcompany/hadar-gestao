import importlib.util
import tempfile
import json
import time
import hmac
import hashlib
import io
import unittest
import threading
import urllib.request
from pathlib import Path

spec=importlib.util.spec_from_file_location('materials',Path(__file__).resolve().parent.parent/'deploy/materials/server.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)

class StorageTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();root=Path(self.tmp.name);self.key=b'x'*48;(root/'key').write_bytes(self.key)
  self.store=mod.Store({'directory':str(root/'objects'),'origins':['https://test.invalid'],'limitBytes':2*1024**3,'minFreeBytes':0,'instances':{'insider-materials':{'secretFile':str(root/'key'),'limitBytes':2*1024**3}}})
 def tearDown(self): self.tmp.cleanup()
 def data(self,mime='image/png',size=20):
  return {'i':'insider-materials','p':'1234567890abcdef/12345678-1234-4234-8234-123456789012.'+mod.MIMES[mime],'s':size,'m':mime,'a':'upload','e':int(time.time())+100}
 def ticket(self,d):
  payload=mod.spool.b64(json.dumps(d).encode());return payload+'.'+mod.spool.b64(hmac.new(self.key,payload.encode(),hashlib.sha256).digest())
 def test_actions_tenants_expiry_and_paths(self):
  d=self.data();self.assertEqual(self.store.authorize(self.ticket(d),'upload'),d)
  for changes in [{'a':'read'},{'e':int(time.time())-1},{'p':'../../etc/passwd'},{'i':'hadar'},{'s':1024**3+1},{'m':'image/svg+xml'},{'n':'name-for-upload'}]:
   with self.assertRaises(mod.spool.Reject):self.store.authorize(self.ticket(d|changes),'upload')
 def test_magic_and_immutable_retry(self):
  payload=b'\x89PNG\r\n\x1a\n'+b'0'*12;d=self.data(size=len(payload));self.store.init(d)
  self.store.chunk(d,0,len(payload),io.BytesIO(payload));self.store.chunk(d,0,len(payload),io.BytesIO(payload))
  with self.assertRaises(mod.spool.Reject):self.store.chunk(d,0,len(payload),io.BytesIO(b'x'*len(payload)))
  self.assertEqual(self.store.complete(d)['sha256'],hashlib.sha256(payload).hexdigest())
  self.assertEqual(self.store.complete(d)['bytes'],len(payload))
  self.assertEqual((self.store.folder(d)/'object').read_bytes(),payload)
 def test_declared_image_cannot_be_html(self):
  payload=b'<html>not an image</html>';d=self.data(size=len(payload));self.store.init(d);self.store.chunk(d,0,len(payload),io.BytesIO(payload))
  with self.assertRaises(mod.spool.Reject):self.store.complete(d)
 def test_200mb_transport_and_assembly_stay_chunked(self):
  # Binary transport fixture, not a playable-video/codec validation.
  size=200*1024**2;d=self.data('video/mp4',size);self.store.authorize(self.ticket(d),'upload');self.store.init(d)
  digest=hashlib.sha256()
  for index,offset in enumerate(range(0,size,mod.spool.CHUNK)):
   part=bytearray(min(mod.spool.CHUNK,size-offset))
   if index==0:part[:12]=b'\x00\x00\x00\x18ftypmp42'
   digest.update(part);self.store.chunk(d,index,len(part),io.BytesIO(part))
  result=self.store.complete(d);self.assertEqual(result['bytes'],size);self.assertEqual(result['sha256'],digest.hexdigest())
  self.assertEqual((self.store.folder(d)/'object').stat().st_size,size)
 def test_48mb_mov_binary_transport_preserves_original_bytes(self):
  # A chunked binary transport fixture, not a playable movie or the customer's file.
  size=48*1024**2;d=self.data('application/octet-stream',size)
  self.store.authorize(self.ticket(d),'upload');self.store.init(d);digest=hashlib.sha256()
  for index,offset in enumerate(range(0,size,mod.spool.CHUNK)):
   part=bytearray(min(mod.spool.CHUNK,size-offset))
   if index==0:part[:12]=b'\x00\x00\x00\x14ftypqt  '
   digest.update(part);self.store.chunk(d,index,len(part),io.BytesIO(part))
  result=self.store.complete(d)
  self.assertEqual(result['mime'],'application/octet-stream');self.assertEqual(result['bytes'],size)
  self.assertEqual(result['sha256'],digest.hexdigest())
  self.assertEqual(self.store.folder(d).joinpath('object').stat().st_size,size)
 def test_arbitrary_content_is_only_authorized_as_binary(self):
  payload=b'<html><script>not executed</script></html>'
  d=self.data('application/octet-stream',len(payload));self.store.init(d);self.store.chunk(d,0,len(payload),io.BytesIO(payload))
  self.assertEqual(self.store.complete(d)['sha256'],hashlib.sha256(payload).hexdigest())
  for changes in [{'m':'text/html'},{'p':d['p'].replace('.bin','.html')},{'s':1024**3+1}]:
   with self.assertRaises(mod.spool.Reject):self.store.authorize(self.ticket(d|changes),'upload')
 def test_binary_read_is_a_download_even_for_active_document_content(self):
  payload=b'<svg xmlns="http://www.w3.org/2000/svg"><script>not executed</script></svg>'
  d=self.data('application/octet-stream',len(payload));self.store.init(d);self.store.chunk(d,0,len(payload),io.BytesIO(payload));self.store.complete(d)
  server=mod.spool.Server(('127.0.0.1',0),mod.Handler);server.store=self.store
  thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  try:
   token=self.ticket(d|{'a':'read'})
   with urllib.request.urlopen('http://127.0.0.1:'+str(server.server_address[1])+'/v1/read?ticket='+token) as response:
    self.assertEqual(response.headers['Content-Type'],'application/octet-stream')
    self.assertEqual(response.headers['Content-Disposition'],'attachment')
    self.assertIn('sandbox',response.headers['Content-Security-Policy'])
    self.assertEqual(response.read(),payload)
  finally:server.shutdown();server.server_close();thread.join()

 def test_one_gb_http_upload_retry_download_and_cleanup_are_streamed(self):
  size=1024**3;d=self.data('application/octet-stream',size);self.store.authorize(self.ticket(d),'upload')
  server=mod.spool.Server(('127.0.0.1',0),mod.Handler);server.store=self.store
  thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  base='http://127.0.0.1:'+str(server.server_address[1])
  def request(action,body=None,index=None):
   token=self.ticket(d|{'a':action,'n':'Vídeo original.MOV'} if action=='read' else d|{'a':action})
   endpoint='chunk' if action=='upload' else action
   url=base+'/v1/'+endpoint+('?ticket='+token if action=='read' else '?index='+str(index) if index is not None else '')
   return urllib.request.urlopen(urllib.request.Request(url,data=body,headers={} if action=='read' else {'Authorization':'Bearer '+token},method='GET' if action=='read' else 'PUT' if action=='upload' else 'POST'),timeout=45)
  try:
   with request('init'):pass
   digest=hashlib.sha256()
   for index,offset in enumerate(range(0,size,mod.spool.CHUNK)):
    part=bytearray(min(mod.spool.CHUNK,size-offset))
    if index==0:part[:12]=b'\x00\x00\x00\x14ftypqt  '
    digest.update(part)
    with request('upload',bytes(part),index):pass
    if index==0:
     with request('upload',bytes(part),index):pass
   with request('complete') as response:self.assertEqual(json.load(response)['sha256'],digest.hexdigest())
   with request('complete') as response:self.assertEqual(json.load(response)['bytes'],size)
   with request('read') as response:
    self.assertIn("filename*=UTF-8''V%C3%ADdeo%20original.MOV",response.headers['Content-Disposition'])
    self.assertIn('sandbox',response.headers['Content-Security-Policy'])
    received=hashlib.sha256();length=0
    while block:=response.read(65536):received.update(block);length+=len(block)
    self.assertEqual(length,size);self.assertEqual(received.hexdigest(),digest.hexdigest())
   with request('delete'):pass
   self.assertFalse(self.store.folder(d).exists())
  finally:server.shutdown();server.server_close();thread.join()

 def test_all_known_formats_accept_one_gb_but_not_one_byte_more(self):
  for mime in mod.MIMES:
   d=self.data(mime,1024**3);self.assertEqual(self.store.authorize(self.ticket(d),'upload')['s'],1024**3)
   with self.assertRaises(mod.spool.Reject):self.store.authorize(self.ticket(d|{'s':1024**3+1}),'upload')
  d=self.data('application/octet-stream',20)|{'a':'read'}
  for name in ['../unsafe','bad\r\nname','x'*181,'']:
   with self.assertRaises(mod.spool.Reject):self.store.authorize(self.ticket(d|{'n':name}),'read')

if __name__=='__main__':unittest.main()
