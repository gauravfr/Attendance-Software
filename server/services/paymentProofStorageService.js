import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import {fileURLToPath} from 'url';

export const proofsRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../uploads/payment-proofs');
const types=new Map([['image/png','.png'],['image/jpeg','.jpg'],['image/webp','.webp'],['application/pdf','.pdf']]);
export const allowedProofTypes=types;

export async function proofDirectory(ownerId){
  const dir=path.join(proofsRoot,String(ownerId));
  await fs.mkdir(dir,{recursive:true});
  return dir;
}

export function proofFilename(mime){
  return `payment-proof-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${types.get(mime)}`;
}

// Client paths are API-relative; the dashboard prefixes them with `/api`.
export function proofUrl(ownerId,filename){
  return `/fee-requests/proofs/${ownerId}/${filename}`;
}

export function resolveProof(ownerId,url){
  const prefix=`/fee-requests/proofs/${ownerId}/`;
  if(!url?.startsWith(prefix))return null;
  const dir=path.resolve(proofsRoot,String(ownerId));
  const target=path.resolve(dir,path.basename(url));
  return target.startsWith(`${dir}${path.sep}`)?target:null;
}
