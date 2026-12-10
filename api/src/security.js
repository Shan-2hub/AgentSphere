import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query } from './db.js';
export function signAccess(user) {
 return jwt.sign({sub:user.id,org:user.organization_id,role:user.role,email:user.email}, process.env.JWT_SECRET, {expiresIn:process.env.ACCESS_TOKEN_TTL || '15m',issuer:'agentsphere'});
}
export async function auth(req,res,next) {
 try {
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  if(!token) return res.status(401).json({error:{code:'UNAUTHENTICATED',message:'Sign in is required'}});
  req.user=jwt.verify(token,process.env.JWT_SECRET,{issuer:'agentsphere'});
  next();
 } catch { res.status(401).json({error:{code:'INVALID_TOKEN',message:'Session is invalid or expired'}}); }
}
export const allow = (...roles) => (req,res,next) => roles.includes(req.user.role) ? next() : res.status(403).json({error:{code:'FORBIDDEN',message:'Your role cannot perform this action'}});
export function encrypt(value) {
 const key=Buffer.from(process.env.ENCRYPTION_KEY || '', 'hex');
 if(key.length!==32) throw new Error('ENCRYPTION_KEY must be 32-byte hex');
 const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
 const encrypted=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return [iv.toString('hex'),cipher.getAuthTag().toString('hex'),encrypted.toString('hex')].join(':');
}
export function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
export async function audit(user,action,type,id,metadata={}) {
 await query('INSERT INTO audit_events(id,organization_id,actor_id,action,resource_type,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6,$7)',
 [crypto.randomUUID(),user.org,user.sub,action,type,String(id||''),JSON.stringify(metadata)]);
}
