import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import multer from 'multer';
import swaggerUi from 'swagger-ui-express';
import { z } from 'zod';
import { createClient } from 'redis';
import { query, pool } from './db.js';
import { auth, allow, signAccess, hash, encrypt, audit } from './security.js';

const app=express();
app.use(helmet());
app.use(cors({origin:true,credentials:true}));
app.use(express.json({limit:'2mb'}));
app.use(rateLimit({windowMs:60_000,limit:180,standardHeaders:true,legacyHeaders:false}));
app.use((req,res,next)=>{req.requestId=crypto.randomUUID();res.setHeader('X-Request-ID',req.requestId);next();});
app.get('/health',async(req,res)=>{try{await query('SELECT 1');res.json({status:'ok',service:'agentsphere-api',database:'ok',requestId:req.requestId});}catch{res.status(503).json({status:'degraded'});}});

const v=express.Router(); app.use('/api/v1',v);
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:Number(process.env.UPLOAD_MAX_MB||15)*1024*1024}});
const uuid=()=>crypto.randomUUID();
const parse=(schema,data)=>{const r=schema.safeParse(data);if(!r.success) throw Object.assign(new Error(r.error.issues.map(x=>x.message).join('; ')),{status:400,code:'VALIDATION_ERROR'});return r.data;};
const signupSchema=z.object({name:z.string().min(2).max(100),organizationName:z.string().min(2).max(120),email:z.string().email(),password:z.string().min(10).max(128)});
const loginSchema=z.object({email:z.string().email(),password:z.string().min(1)});
const agentSchema=z.object({name:z.string().min(2).max(100),description:z.string().max(1000).optional(),systemPrompt:z.string().min(1).max(12000),provider:z.enum(['auto','openai','mock']).default('auto'),model:z.string().min(1).max(100).default(process.env.OPENAI_MODEL || 'mock-deterministic-v1'),maxSteps:z.number().int().min(1).max(20).default(8)});
const roleCanWrite=['owner','builder','admin'];
v.post('/auth/signup',async(req,res,next)=>{try{
 const d=parse(signupSchema,req.body), id=uuid(), org=uuid();
 const client=await pool.connect();
 try {await client.query('BEGIN');
  const exists=await client.query('SELECT 1 FROM users WHERE email=$1',[d.email.toLowerCase()]);
  if(exists.rowCount) throw Object.assign(new Error('An account with this email already exists'),{status:409});
  await client.query('INSERT INTO organizations(id,name) VALUES($1,$2)',[org,d.organizationName]);
  const user={id,organization_id:org,name:d.name,email:d.email.toLowerCase(),role:'owner'};
  await client.query('INSERT INTO users(id,organization_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5,$6)',[id,org,d.name,user.email,await bcrypt.hash(d.password,12),'owner']);
  await client.query('COMMIT');
  res.status(201).json({accessToken:signAccess(user),user:{id, name:d.name,email:user.email,role:'owner'},organization:{id:org,name:d.organizationName}});
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }catch(e){next(e);}});
v.post('/auth/signin',async(req,res,next)=>{try{
 const d=parse(loginSchema,req.body),r=await query('SELECT * FROM users WHERE email=$1',[d.email.toLowerCase()]);
 if(!r.rowCount||!(await bcrypt.compare(d.password,r.rows[0].password_hash))) return res.status(401).json({error:{code:'INVALID_CREDENTIALS',message:'Email or password is incorrect'}});
 const u=r.rows[0];res.json({accessToken:signAccess(u),user:{id:u.id,name:u.name,email:u.email,role:u.role},organizationId:u.organization_id});
 }catch(e){next(e);}});
v.get('/auth/me',auth,async(req,res,next)=>{try{const r=await query('SELECT u.id,u.name,u.email,u.role,o.id organization_id,o.name organization_name,o.plan,o.monthly_execution_limit FROM users u JOIN organizations o ON o.id=u.organization_id WHERE u.id=$1',[req.user.sub]);res.json(r.rows[0]||{});}catch(e){next(e);}});
v.post('/auth/refresh',auth,async(req,res,next)=>{try{const r=await query('SELECT id,organization_id,name,email,role FROM users WHERE id=$1 AND organization_id=$2',[req.user.sub,req.user.org]);if(!r.rowCount)return res.status(401).json({error:{code:'SESSION_REVOKED',message:'Account is unavailable'}});res.json({accessToken:signAccess(r.rows[0])});}catch(e){next(e);}});
v.post('/auth/signout',auth,(req,res)=>res.json({ok:true}));

v.get('/organization',auth,async(req,res,next)=>{try{const r=await query('SELECT id,name,plan,monthly_execution_limit,created_at FROM organizations WHERE id=$1',[req.user.org]);res.json(r.rows[0]);}catch(e){next(e);}});
v.patch('/organization',auth,allow('owner','admin'),async(req,res,next)=>{try{const d=parse(z.object({name:z.string().min(2).max(120),monthlyExecutionLimit:z.number().int().min(1).max(100000)}),req.body);const r=await query('UPDATE organizations SET name=$1,monthly_execution_limit=$2 WHERE id=$3 RETURNING id,name,plan,monthly_execution_limit',[d.name,d.monthlyExecutionLimit,req.user.org]);await audit(req.user,'organization.updated','organization',req.user.org);res.json(r.rows[0]);}catch(e){next(e);}});
v.get('/members',auth,async(req,res,next)=>{try{const r=await query('SELECT id,name,email,role,created_at FROM users WHERE organization_id=$1 ORDER BY created_at',[req.user.org]);res.json(r.rows);}catch(e){next(e);}});
v.post('/members',auth,allow('owner','admin'),async(req,res,next)=>{try{const d=parse(z.object({name:z.string().min(2),email:z.string().email(),password:z.string().min(10),role:z.enum(['builder','operator','auditor'])}),req.body);const id=uuid();await query('INSERT INTO users(id,organization_id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5,$6)',[id,req.user.org,d.name,d.email.toLowerCase(),await bcrypt.hash(d.password,12),d.role]);await audit(req.user,'member.created','user',id);res.status(201).json({id,name:d.name,email:d.email,role:d.role});}catch(e){next(e);}});

v.get('/agents',auth,async(req,res,next)=>{try{const r=await query('SELECT id,name,description,system_prompt,provider,model,max_steps,status,created_at FROM agents WHERE organization_id=$1 ORDER BY created_at DESC',[req.user.org]);res.json(r.rows);}catch(e){next(e);}});
v.post('/agents',auth,allow(...roleCanWrite),async(req,res,next)=>{try{const d=parse(agentSchema,req.body),id=uuid();await query('INSERT INTO agents(id,organization_id,name,description,system_prompt,provider,model,max_steps,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,req.user.org,d.name,d.description||'',d.systemPrompt,d.provider,d.model,d.maxSteps,req.user.sub]);await query('INSERT INTO prompt_versions(id,organization_id,agent_id,version,content,change_note,created_by) VALUES($1,$2,$3,1,$4,$5,$6)',[uuid(),req.user.org,id,d.systemPrompt,'Initial prompt',req.user.sub]);await audit(req.user,'agent.created','agent',id);res.status(201).json({id,...d,status:'active'});}catch(e){next(e);}});
v.patch('/agents/:id',auth,allow(...roleCanWrite),async(req,res,next)=>{try{const d=parse(z.object({name:z.string().min(2).optional(),description:z.string().max(1000).optional(),systemPrompt:z.string().min(1).optional(),provider:z.enum(['auto','openai','mock']).optional(),model:z.string().optional(),maxSteps:z.number().int().min(1).max(20).optional(),status:z.enum(['active','paused']).optional()}),req.body);const old=await query('SELECT * FROM agents WHERE id=$1 AND organization_id=$2',[req.params.id,req.user.org]);if(!old.rowCount)return res.status(404).json({error:{code:'NOT_FOUND',message:'Agent not found'}});const a={...old.rows[0],...Object.fromEntries(Object.entries(d).map(([k,val])=>[({systemPrompt:'system_prompt',maxSteps:'max_steps'}[k]||k),val]))};await query('UPDATE agents SET name=$1,description=$2,system_prompt=$3,provider=$4,model=$5,max_steps=$6,status=$7,updated_at=now() WHERE id=$8 AND organization_id=$9',[a.name,a.description,a.system_prompt,a.provider,a.model,a.max_steps,a.status,req.params.id,req.user.org]);if(d.systemPrompt){const n=await query('SELECT COALESCE(MAX(version),0)+1 n FROM prompt_versions WHERE agent_id=$1',[req.params.id]);await query('INSERT INTO prompt_versions(id,organization_id,agent_id,version,content,change_note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',[uuid(),req.user.org,req.params.id,n.rows[0].n,d.systemPrompt,req.body.changeNote||'Prompt update',req.user.sub]);}await audit(req.user,'agent.updated','agent',req.params.id);res.json({id:req.params.id,...d});}catch(e){next(e);}});
v.get('/agents/:id/prompts',auth,async(req,res,next)=>{try{const r=await query('SELECT id,version,content,change_note,created_at FROM prompt_versions WHERE agent_id=$1 AND organization_id=$2 ORDER BY version DESC',[req.params.id,req.user.org]);res.json(r.rows);}catch(e){next(e);}});

v.get('/tools',auth,async(req,res,next)=>{try{const r=await query('SELECT id,name,description,schema,endpoint,enabled,requires_approval,created_at FROM tools WHERE organization_id=$1 ORDER BY name',[req.user.org]);res.json(r.rows);}catch(e){next(e);}});
v.post('/tools',auth,allow(...roleCanWrite),async(req,res,next)=>{try{const d=parse(z.object({name:z.string().min(2).max(80),description:z.string().min(5).max(500),schema:z.record(z.any()).default({}),endpoint:z.string().url().optional(),enabled:z.boolean().default(false),requiresApproval:z.boolean().default(true)}),req.body);if(d.endpoint&&!['https:'].includes(new URL(d.endpoint).protocol))throw Object.assign(new Error('Tool endpoints must use HTTPS'),{status:400});const id=uuid();await query('INSERT INTO tools(id,organization_id,name,description,schema,endpoint,enabled,requires_approval) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,req.user.org,d.name,d.description,JSON.stringify(d.schema),d.endpoint||null,d.enabled,d.requiresApproval]);await audit(req.user,'tool.registered','tool',id);res.status(201).json({id,...d});}catch(e){next(e);}});
v.patch('/tools/:id',auth,allow(...roleCanWrite),async(req,res,next)=>{try{const d=parse(z.object({enabled:z.boolean(),requiresApproval:z.boolean().optional()}),req.body);const r=await query('UPDATE tools SET enabled=$1,requires_approval=COALESCE($2,requires_approval) WHERE id=$3 AND organization_id=$4 RETURNING id,name,enabled,requires_approval',[d.enabled,d.requiresApproval??null,req.params.id,req.user.org]);if(!r.rowCount)return res.status(404).json({error:{code:'NOT_FOUND',message:'Tool not found'}});await audit(req.user,'tool.permission_changed','tool',req.params.id,d);res.json(r.rows[0]);}catch(e){next(e);}});

v.get('/knowledge',auth,async(req,res,next)=>{try{const r=await query('SELECT id,filename,content_type,status,chunk_count,error,created_at FROM knowledge_sources WHERE organization_id=$1 ORDER BY created_at DESC',[req.user.org]);res.json(r.rows);}catch(e){next(e);}});
v.post('/knowledge',auth,upload.single('file'),async(req,res,next)=>{try{if(!req.file)return res.status(400).json({error:{code:'FILE_REQUIRED',message:'Choose a document to upload'}});const allowed=['text/plain','text/markdown','application/pdf'];if(!allowed.includes(req.file.mimetype))return res.status(415).json({error:{code:'UNSUPPORTED_FILE',message:'Supported formats: PDF, TXT and Markdown'}});const id=uuid();await query('INSERT INTO knowledge_sources(id,organization_id,filename,content_type,status) VALUES($1,$2,$3,$4,$5)',[id,req.user.org,req.file.originalname,req.file.mimetype,'processing']);const form=new FormData();form.append('file',new Blob([req.file.buffer],{type:req.file.mimetype}),req.file.originalname);form.append('tenant_id',req.user.org);form.append('source_id',id);try{const r=await fetch(`${process.env.GATEWAY_URL}/ingest`,{method:'POST',body:form,signal:AbortSignal.timeout(60000)});const result=await r.json();if(!r.ok)throw new Error(result.detail||'Ingestion failed');await query('UPDATE knowledge_sources SET status=$1,chunk_count=$2 WHERE id=$3 AND organization_id=$4',[result.status,result.chunks,id,req.user.org]);res.status(201).json({id,...result,filename:req.file.originalname});}catch(err){await query('UPDATE knowledge_sources SET status=$1,error=$2 WHERE id=$3 AND organization_id=$4',['failed',err.message.slice(0,500),id,req.user.org]);throw err;}}catch(e){next(e);}});
v.post('/knowledge/search',auth,async(req,res,next)=>{try{const d=parse(z.object({query:z.string().min(2).max(2000),limit:z.number().int().min(1).max(10).default(5)}),req.body);const r=await fetch(`${process.env.GATEWAY_URL}/retrieve`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({tenant_id:req.user.org,query:d.query,limit:d.limit}),signal:AbortSignal.timeout(15000)});const data=await r.json();if(!r.ok)throw new Error(data.detail||'Retrieval failed');res.json(data);}catch(e){next(e);}});

v.post('/executions',auth,async(req,res,next)=>{try{
 const d=parse(z.object({agentId:z.string().uuid(),input:z.string().min(1).max(12000),idempotencyKey:z.string().min(8).max(120).optional()}),req.body);
 if(d.idempotencyKey){const prior=await query('SELECT * FROM executions WHERE organization_id=$1 AND idempotency_key=$2',[req.user.org,d.idempotencyKey]);if(prior.rowCount)return res.json(prior.rows[0]);}
 const count=await query("SELECT count(*)::int n FROM executions WHERE organization_id=$1 AND created_at>=date_trunc('month',now())",[req.user.org]);
 const org=await query('SELECT monthly_execution_limit FROM organizations WHERE id=$1',[req.user.org]);
 if(count.rows[0].n>=org.rows[0].monthly_execution_limit)return res.status(429).json({error:{code:'USAGE_LIMIT',message:'Monthly execution limit reached'}});
 const ar=await query("SELECT * FROM agents WHERE id=$1 AND organization_id=$2 AND status='active'",[d.agentId,req.user.org]);if(!ar.rowCount)return res.status(404).json({error:{code:'AGENT_NOT_FOUND',message:'Active agent not found'}});
 const agent=ar.rows[0],id=uuid();
 await query('INSERT INTO executions(id,organization_id,agent_id,user_id,status,input,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,req.user.org,agent.id,req.user.sub,'running',d.input,d.idempotencyKey||null]);
 try {
  const gr=await fetch(`${process.env.GATEWAY_URL}/generate`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({tenant_id:req.user.org,system_prompt:agent.system_prompt,user_input:d.input,provider:agent.provider,model:agent.model,max_steps:Math.min(agent.max_steps,Number(process.env.MAX_AGENT_STEPS||8))}),signal:AbortSignal.timeout(45000)});
  const out=await gr.json();if(!gr.ok)throw new Error(out.detail||'Model gateway failed');
  let status='completed',approvalId=null;
  const tool=await query('SELECT id,name,requires_approval FROM tools WHERE organization_id=$1 AND enabled=true ORDER BY name LIMIT 1',[req.user.org]);
  if(out.proposed_tool&&tool.rowCount){const ap=uuid();await query('INSERT INTO approvals(id,organization_id,execution_id,action) VALUES($1,$2,$3,$4)',[ap,req.user.org,id,JSON.stringify({tool:tool.rows[0].name,proposal:out.proposed_tool})]);approvalId=ap;status='awaiting_approval';}
  await query('UPDATE executions SET status=$1,output=$2,provider=$3,model=$4,prompt_tokens=$5,completion_tokens=$6,estimated_cost=$7,steps=$8 WHERE id=$9 AND organization_id=$10',[status,out.output,out.provider,out.model,out.usage?.prompt_tokens||0,out.usage?.completion_tokens||0,out.usage?.estimated_cost||0,JSON.stringify(out.steps||[]),id,req.user.org]);
  await audit(req.user,'agent.executed','execution',id,{status,provider:out.provider});
  res.status(201).json({id,status,output:out.output,provider:out.provider,model:out.model,usage:out.usage,approvalId,steps:out.steps});
 }catch(err){await query('UPDATE executions SET status=$1,error=$2 WHERE id=$3 AND organization_id=$4',['failed',err.message.slice(0,500),id,req.user.org]);throw err;}
 }catch(e){next(e);}});
v.get('/executions',auth,async(req,res,next)=>{try{const limit=Math.min(Number(req.query.limit)||50,100),r=await query('SELECT id,agent_id,status,input,output,provider,model,prompt_tokens,completion_tokens,estimated_cost,steps,error,created_at FROM executions WHERE organization_id=$1 ORDER BY created_at DESC LIMIT $2',[req.user.org,limit]);res.json(r.rows);}catch(e){next(e);}});
v.get('/executions/:id',auth,async(req,res,next)=>{try{const r=await query('SELECT * FROM executions WHERE id=$1 AND organization_id=$2',[req.params.id,req.user.org]);if(!r.rowCount)return res.status(404).json({error:{code:'NOT_FOUND',message:'Execution not found'}});res.json(r.rows[0]);}catch(e){next(e);}});
v.get('/approvals',auth,async(req,res,next)=>{try{const r=await query('SELECT id,execution_id,action,status,created_at FROM approvals WHERE organization_id=$1 ORDER BY created_at DESC',[req.user.org]);res.json(r.rows);}catch(e){next(e);}});
v.post('/approvals/:id/decision',auth,allow('owner','builder','operator','admin'),async(req,res,next)=>{try{const d=parse(z.object({decision:z.enum(['approved','rejected'])}),req.body);const r=await query("UPDATE approvals SET status=$1,decided_by=$2,decided_at=now() WHERE id=$3 AND organization_id=$4 AND status='pending' RETURNING id,execution_id,status",[d.decision,req.user.sub,req.params.id,req.user.org]);if(!r.rowCount)return res.status(404).json({error:{code:'NOT_PENDING',message:'Approval is unavailable or already decided'}});await query('UPDATE executions SET status=$1 WHERE id=$2 AND organization_id=$3',['approved'===d.decision?'completed':'rejected',r.rows[0].execution_id,req.user.org]);await audit(req.user,'approval.decided','approval',req.params.id,d);res.json(r.rows[0]);}catch(e){next(e);}});
v.get('/usage',auth,async(req,res,next)=>{try{const r=await query("SELECT count(*)::int executions,COALESCE(sum(prompt_tokens+completion_tokens),0)::bigint tokens,COALESCE(sum(estimated_cost),0)::numeric(12,6) estimated_cost FROM executions WHERE organization_id=$1 AND created_at>=date_trunc('month',now())",[req.user.org]);const o=await query('SELECT monthly_execution_limit,plan FROM organizations WHERE id=$1',[req.user.org]);res.json({...r.rows[0],limit:o.rows[0].monthly_execution_limit,plan:o.rows[0].plan,period:new Date().toISOString().slice(0,7)});}catch(e){next(e);}});
v.get('/billing',auth,async(req,res,next)=>{try{const r=await query('SELECT plan,monthly_execution_limit,created_at FROM organizations WHERE id=$1',[req.user.org]);res.json({simulation:true,...r.rows[0],note:'No real payments are processed.'});}catch(e){next(e);}});
v.post('/billing/plan',auth,allow('owner','admin'),async(req,res,next)=>{try{const d=parse(z.object({plan:z.enum(['starter','growth','scale'])}),req.body);const limits={starter:1000,growth:10000,scale:100000};const r=await query('UPDATE organizations SET plan=$1,monthly_execution_limit=$2 WHERE id=$3 RETURNING plan,monthly_execution_limit',[d.plan,limits[d.plan],req.user.org]);await audit(req.user,'billing.plan_simulated','organization',req.user.org,d);res.json({simulation:true,...r.rows[0]});}catch(e){next(e);}});
v.put('/providers/:provider',auth,allow('owner','admin'),async(req,res,next)=>{try{const d=parse(z.object({apiKey:z.string().min(10).max(500)}),req.body);const provider=req.params.provider;if(!['openai'].includes(provider))return res.status(400).json({error:{code:'PROVIDER_UNSUPPORTED',message:'Provider is not supported'}});const enc=encrypt(d.apiKey);await query('INSERT INTO provider_secrets(id,organization_id,provider,encrypted_secret) VALUES($1,$2,$3,$4) ON CONFLICT(organization_id,provider) DO UPDATE SET encrypted_secret=EXCLUDED.encrypted_secret',[uuid(),req.user.org,provider,enc]);await audit(req.user,'provider.configured','provider',provider);res.json({provider,configured:true,secret:'stored-encrypted'});}catch(e){next(e);}});
v.get('/audit',auth,allow('owner','auditor','admin'),async(req,res,next)=>{try{const r=await query('SELECT action,resource_type,resource_id,metadata,created_at FROM audit_events WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 100',[req.user.org]);res.json(r.rows);}catch(e){next(e);}});

const openapi={openapi:'3.0.3',info:{title:'AgentSphere API',version:'1.0.0'},servers:[{url:'http://localhost:4030/api/v1'}],paths:{'/auth/signup':{post:{summary:'Create organization and owner account'}},'/auth/signin':{post:{summary:'Sign in'}},'/agents':{get:{summary:'List tenant agents'},post:{summary:'Create agent'}},'/knowledge':{get:{summary:'List knowledge sources'},post:{summary:'Ingest PDF/TXT/Markdown'}},'/executions':{get:{summary:'List execution traces'},post:{summary:'Run agent'}},'/approvals':{get:{summary:'List human approvals'}},'/usage':{get:{summary:'Current usage'}},'/billing':{get:{summary:'Simulated subscription'}}}};
app.get('/api-docs.json',(req,res)=>res.json(openapi));
app.use('/api-docs',swaggerUi.serve,swaggerUi.setup(openapi));
app.use((err,req,res,next)=>{console.error(JSON.stringify({level:'error',requestId:req.requestId,message:err.message}));res.status(err.status||500).json({error:{code:err.code||'INTERNAL_ERROR',message:err.status?err.message:'Request could not be completed',requestId:req.requestId}});});
const port=Number(process.env.PORT||process.env.API_PORT||4030);
const redis=createClient({url:process.env.REDIS_URL});redis.on('error',e=>console.error('Redis unavailable:',e.message));redis.connect().catch(()=>{});
const server=app.listen(port,()=>console.log(`AgentSphere API listening on ${port}`));
async function shutdown(){server.close();try{await redis.quit();}catch{}await pool.end();process.exit(0);}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
