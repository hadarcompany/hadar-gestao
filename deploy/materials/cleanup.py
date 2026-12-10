#!/usr/bin/env python3
"""Remove only old orphaned materials after a successful database inventory.

Submitted task attachments remain until removed from the app. Database failures
abort cleanup, and no names, URLs or credentials are written to logs.
"""
import json
import shutil
import subprocess
import time
import argparse
import re
from pathlib import Path

CODE = r'''
const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();
(async()=>{try{
const attachments=await p.taskAttachment.findMany({where:{data:{startsWith:'vps-material:'}},select:{data:true}});
const drafts=await p.clientMaterialSubmission.findMany({where:{submitted:false,createdAt:{gt:new Date(Date.now()-86400000)}},select:{assets:true}});
console.log(JSON.stringify([...attachments.map(a=>JSON.parse(a.data.slice(13)).path),...drafts.flatMap(d=>d.assets.map(a=>a.path))]));
}finally{await p.$disconnect()}})().catch(()=>process.exit(1));
'''

def inventory(instance):
    if instance.get('container'):
        command=['docker','exec','-i',instance['container'],'node']
    else:
        command=['docker','run','--rm','-i','--network','host','--memory=256m','--env-file',instance['environmentFile'],instance['image'],'node']
    result=subprocess.run(command,input=CODE,text=True,capture_output=True,timeout=120,check=True)
    values=json.loads(result.stdout)
    if not isinstance(values,list) or any(not isinstance(p,str) or not re.fullmatch(r'[a-f0-9]{16}/[a-f0-9-]{36}\.(jpg|png|webp|mp4|bin)',p) for p in values):
        raise ValueError('Invalid protected material inventory')
    return set(values)

def cleanup(instance, protected, dry_run=False):
    source=Path(instance['directory'])
    if source.is_symlink():raise ValueError('Invalid material root')
    root=source.resolve()
    if root not in (Path('/srv/insider-materials/insider-materials'),Path('/srv/insider-materials/hadar-materials')) or not root.is_dir():raise ValueError('Invalid material root')
    removed=0
    for manifest_path in root.glob('*/manifest.json'):
        manifest=json.loads(manifest_path.read_text())
        cutoff=7*86400 if manifest.get('ready') else 2*86400
        folder=manifest_path.parent.resolve()
        assert folder.parent==root
        if manifest['p'] not in protected and time.time()-manifest.get('createdAt',time.time())>cutoff:
            if not dry_run:shutil.rmtree(folder)
            removed+=1
    return removed

if __name__ == '__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--config',type=Path);parser.add_argument('--dry-run',action='store_true');args=parser.parse_args()
    instances=json.loads(args.config.read_text()) if args.config else [{'container':'gestao-insidermidia-app-1','directory':'/srv/insider-materials/insider-materials'}]
    # Every inventory must succeed before any deletion begins.
    protected=[inventory(instance) for instance in instances]
    removed=sum(cleanup(instance,files,args.dry_run) for instance,files in zip(instances,protected))
    print(json.dumps({'orphanedMaterialsRemoved':removed,'dryRun':args.dry_run,'instances':len(instances)}))
