import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getModelSpec, type ResponseFormatMode, type ThinkingLevel } from './config.ts';

export interface ConversationRow { id:string; title:string; createdAt:string; updatedAt:string; messageCount:number; lastMessagePreview:string|null; }
export interface MessageRow { id:string; conversationId:string; role:'user'|'assistant'; content:string; model:string|null; responseFormat:ResponseFormatMode; jsonValid:boolean|null; inputTokens:number|null; outputTokens:number|null; thoughtTokens:number|null; cachedTokens:number|null; totalTokens:number|null; status:'completed'|'stopped'|'error'; errorMessage:string|null; clientRequestId:string|null; createdAt:string; }
export interface WorkspaceSettings { systemInstruction:string; model:string; maxOutputTokens:number; thinkingLevel:ThinkingLevel; temperature:number|null; responseFormat:ResponseFormatMode; inputCostPerMillion:number|null; outputCostPerMillion:number|null; updatedAt:string; }
export interface UsageModelBreakdown { model:string; assistantMessages:number; messagesWithTokenData:number; inputTokens:number; outputTokens:number; thoughtTokens:number; cachedTokens:number; totalTokens:number; }
export interface UsageSummary { totalConversations:number; totalMessages:number; totalUserMessages:number; totalAssistantMessages:number; errorMessages:number; stoppedMessages:number; messagesWithTokenData:number; totalInputTokens:number; totalOutputTokens:number; totalThoughtTokens:number; totalCachedTokens:number; totalTokens:number; hasAnyTokenData:boolean; pricingConfigured:boolean; inputCostPerMillion:number|null; outputCostPerMillion:number|null; estimatedInputCost:number|null; estimatedOutputCost:number|null; estimatedTotalCost:number|null; byModel:UsageModelBreakdown[]; recentActivity:Array<{date:string;messages:number;inputTokens:number;outputTokens:number}>; }
export interface CreateMessageInput { conversationId:string; role:'user'|'assistant'; content:string; model?:string|null; responseFormat?:ResponseFormatMode; jsonValid?:boolean|null; inputTokens?:number|null; outputTokens?:number|null; thoughtTokens?:number|null; cachedTokens?:number|null; totalTokens?:number|null; status?:'completed'|'stopped'|'error'; errorMessage?:string|null; clientRequestId?:string|null; }

type DbRow = Record<string, any>;
const DEFAULT_INSTRUCTION = 'You are NEXORA AI, a concise, accurate, and thoughtful executive assistant. Structure responses clearly with headings, lists, or tables only when they improve comprehension.';
const n = (v:any):number => v == null ? 0 : Number(v);
const nullableNumber = (v:any):number|null => v == null ? null : Number(v);
function mapConversation(r:DbRow, messages:DbRow[]=[]):ConversationRow {
 const latest=[...messages].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];
 return {id:String(r.id),title:String(r.title),createdAt:String(r.created_at),updatedAt:String(r.updated_at),messageCount:messages.length,lastMessagePreview:latest?.content ? String(latest.content).slice(0,90):null};
}
function mapMessage(r:DbRow):MessageRow {
 return {id:String(r.id),conversationId:String(r.conversation_id),role:r.role==='assistant'?'assistant':'user',content:String(r.content??''),model:r.model??null,responseFormat:r.response_format==='json'?'json':'text',jsonValid:typeof r.json_valid==='boolean'?r.json_valid:null,inputTokens:nullableNumber(r.input_tokens),outputTokens:nullableNumber(r.output_tokens),thoughtTokens:nullableNumber(r.thought_tokens),cachedTokens:nullableNumber(r.cached_tokens),totalTokens:nullableNumber(r.total_tokens),status:r.status==='stopped'?'stopped':r.status==='error'?'error':'completed',errorMessage:r.error_message??null,clientRequestId:r.client_request_id??null,createdAt:String(r.created_at)};
}
export class NexoraDatabase {
 private readonly db:SupabaseClient;
 private readonly defaultModel:string;
 private readonly userContext = new AsyncLocalStorage<string>();
 async claimLegacyData(userId:string):Promise<void> {
  const { error } = await this.db.rpc('claim_legacy_data_for_user', { target_user_id: userId });
  if(error) throw new Error('Unable to safely assign legacy workspace data: '+error.message);
 }
 runAsUser<T>(userId:string, callback:()=>T):T { return this.userContext.run(userId, callback); }
 private currentUserId():string { const id=this.userContext.getStore(); if(!id) throw new Error('Authenticated user context is required.'); return id; }
 constructor(_dbPath:string, defaultModel:string) {
  const url=(process.env.SUPABASE_URL||'').trim();
  const key=(process.env.SUPABASE_SERVICE_ROLE_KEY||'').trim();
  if(!url||!key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured server-side.');
  this.db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  this.defaultModel=defaultModel;
 }
 async close():Promise<void> {}
 private async result<T>(query:PromiseLike<{data:T|null,error:any}>):Promise<T> {
  const {data,error}=await query; if(error) throw new Error('Database operation failed: '+error.message); return data as T;
 }
 private async rawSettings():Promise<DbRow> {
  const userId=this.currentUserId();
  const existing=await this.result(this.db.from('settings').select('*').eq('user_id',userId).maybeSingle());
  if(existing) return existing;
  const spec=getModelSpec(this.defaultModel);
  return await this.result(this.db.from('settings').upsert({id:null,user_id:userId,system_instruction:DEFAULT_INSTRUCTION,model:this.defaultModel,max_output_tokens:spec?.defaultMaxOutputTokens??8192,thinking_level:spec?.defaultThinkingLevel??'medium',temperature:null,response_format:'text',input_cost_per_million:null,output_cost_per_million:null,updated_at:new Date().toISOString()},{onConflict:'user_id'}).select('*').single());
 }
 async listConversations(searchQuery=''):Promise<ConversationRow[]> {
  const rows=await this.result(this.db.from('conversations').select('*,messages(id,content,created_at)').eq('user_id',this.currentUserId()).order('updated_at',{ascending:false}));
  const q=searchQuery.trim().toLocaleLowerCase();
  return (rows as DbRow[]).filter(r=>!q||String(r.title).toLocaleLowerCase().includes(q)||(r.messages||[]).some((m:DbRow)=>String(m.content).toLocaleLowerCase().includes(q))).map(r=>mapConversation(r,r.messages||[]));
 }
 async getConversation(id:string):Promise<ConversationRow|null> {
  const row=await this.result(this.db.from('conversations').select('*,messages(id,content,created_at)').eq('id',id).eq('user_id',this.currentUserId()).maybeSingle());
  return row?mapConversation(row,row.messages||[]):null;
 }
 async createConversation(title='New Conversation'):Promise<ConversationRow> {
  const now=new Date().toISOString(), id='conv_'+crypto.randomUUID();
  const row=await this.result(this.db.from('conversations').insert({id,title,user_id:this.currentUserId(),created_at:now,updated_at:now}).select('*').single());
  return mapConversation(row);
 }
 async renameConversation(id:string,title:string):Promise<ConversationRow|null> {
  const row=await this.result(this.db.from('conversations').update({title,updated_at:new Date().toISOString()}).eq('id',id).eq('user_id',this.currentUserId()).select('*').maybeSingle());
  return row?await this.getConversation(id):null;
 }
 async deleteConversation(id:string):Promise<boolean> {
  const rows=await this.result(this.db.from('conversations').delete().eq('id',id).eq('user_id',this.currentUserId()).select('id')); return (rows as DbRow[]).length>0;
 }
 async getMessages(conversationId:string):Promise<MessageRow[]> {
  if(!await this.getConversation(conversationId)) return [];
  const rows=await this.result(this.db.from('messages').select('*').eq('conversation_id',conversationId).order('created_at',{ascending:true}).order('id',{ascending:true}));
  return (rows as DbRow[]).map(mapMessage);
 }
 async findMessageByClientRequestId(conversationId:string,clientRequestId:string):Promise<MessageRow|null> {
  if(!await this.getConversation(conversationId)) return null;
  const row=await this.result(this.db.from('messages').select('*').eq('conversation_id',conversationId).eq('client_request_id',clientRequestId).maybeSingle()); return row?mapMessage(row):null;
 }
 async getMessageById(conversationId:string,messageId:string):Promise<MessageRow|null> {
  if(!await this.getConversation(conversationId)) return null;
  const row=await this.result(this.db.from('messages').select('*').eq('conversation_id',conversationId).eq('id',messageId).maybeSingle()); return row?mapMessage(row):null;
 }
 async createMessage(input:CreateMessageInput):Promise<MessageRow> {
  if(!await this.getConversation(input.conversationId)) throw new Error('Conversation not found.');
  const now=new Date().toISOString(), id='msg_'+crypto.randomUUID();
  const row=await this.result(this.db.from('messages').insert({id,conversation_id:input.conversationId,role:input.role,content:input.content,model:input.model??null,response_format:input.responseFormat??'text',json_valid:input.jsonValid??null,input_tokens:input.inputTokens??null,output_tokens:input.outputTokens??null,thought_tokens:input.thoughtTokens??null,cached_tokens:input.cachedTokens??null,total_tokens:input.totalTokens??null,status:input.status??'completed',error_message:input.errorMessage??null,client_request_id:input.clientRequestId??null,created_at:now}).select('*').single());
  await this.db.from('conversations').update({updated_at:now}).eq('id',input.conversationId).eq('user_id',this.currentUserId());
  return mapMessage(row);
 }
 async getSettings():Promise<WorkspaceSettings> {
  const r=await this.rawSettings(), rawModel=String(r.model), model=getModelSpec(rawModel)?rawModel:this.defaultModel, spec=getModelSpec(model), rawThinking=String(r.thinking_level) as ThinkingLevel;
  return {systemInstruction:String(r.system_instruction??''),model,maxOutputTokens:n(r.max_output_tokens)||spec?.defaultMaxOutputTokens||8192,thinkingLevel:spec?.thinkingLevels.includes(rawThinking)?rawThinking:(spec?.defaultThinkingLevel??'medium'),temperature:nullableNumber(r.temperature),responseFormat:r.response_format==='json'?'json':'text',inputCostPerMillion:nullableNumber(r.input_cost_per_million),outputCostPerMillion:nullableNumber(r.output_cost_per_million),updatedAt:String(r.updated_at)};
 }
 async updateSettings(next:Omit<WorkspaceSettings,'updatedAt'>):Promise<WorkspaceSettings> {
  await this.rawSettings();
  await this.result(this.db.from('settings').update({system_instruction:next.systemInstruction,model:next.model,max_output_tokens:next.maxOutputTokens,thinking_level:next.thinkingLevel,temperature:next.temperature,response_format:next.responseFormat,input_cost_per_million:next.inputCostPerMillion,output_cost_per_million:next.outputCostPerMillion,updated_at:new Date().toISOString()}).eq('user_id',this.currentUserId()).select('*').single());
  return this.getSettings();
 }
 async getUsageSummary():Promise<UsageSummary> {
  const settings=await this.getSettings();
  const [convs,msgs]=await Promise.all([this.result(this.db.from('conversations').select('id').eq('user_id',this.currentUserId())),this.result(this.db.from('messages').select('*,conversations!inner(user_id)').eq('conversations.user_id',this.currentUserId()))]);
  const rows=msgs as DbRow[], assistant=rows.filter(r=>r.role==='assistant');
  const withTokens=(r:DbRow)=>r.input_tokens!=null||r.output_tokens!=null||r.total_tokens!=null;
  const sum=(key:string,arr=rows)=>arr.reduce((s,r)=>s+n(r[key]),0);
  const totalInputTokens=sum('input_tokens'),totalOutputTokens=sum('output_tokens'),totalThoughtTokens=sum('thought_tokens'),totalCachedTokens=sum('cached_tokens'),totalTokens=sum('total_tokens'),messagesWithTokenData=rows.filter(withTokens).length;
  const by=new Map<string,DbRow[]>();
  for(const r of assistant){const k=String(r.model??'Unknown');by.set(k,[...(by.get(k)||[]),r]);}
  const byModel=[...by.entries()].map(([model,a])=>({model,assistantMessages:a.length,messagesWithTokenData:a.filter(withTokens).length,inputTokens:sum('input_tokens',a),outputTokens:sum('output_tokens',a),thoughtTokens:sum('thought_tokens',a),cachedTokens:sum('cached_tokens',a),totalTokens:sum('total_tokens',a)})).sort((a,b)=>b.assistantMessages-a.assistantMessages||a.model.localeCompare(b.model));
  const days=new Map<string,DbRow[]>();
  for(const r of rows){const d=String(r.created_at).slice(0,10);days.set(d,[...(days.get(d)||[]),r]);}
  const recentActivity=[...days.entries()].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,14).map(([date,a])=>({date,messages:a.length,inputTokens:sum('input_tokens',a),outputTokens:sum('output_tokens',a)})).reverse();
  const pricingConfigured=settings.inputCostPerMillion!==null&&settings.outputCostPerMillion!==null,hasAnyTokenData=messagesWithTokenData>0;
  const estimatedInputCost=pricingConfigured&&hasAnyTokenData?totalInputTokens/1e6*(settings.inputCostPerMillion??0):null;
  const estimatedOutputCost=pricingConfigured&&hasAnyTokenData?totalOutputTokens/1e6*(settings.outputCostPerMillion??0):null;
  return {totalConversations:(convs as DbRow[]).length,totalMessages:rows.length,totalUserMessages:rows.filter(r=>r.role==='user').length,totalAssistantMessages:assistant.length,errorMessages:rows.filter(r=>r.status==='error').length,stoppedMessages:rows.filter(r=>r.status==='stopped').length,messagesWithTokenData,totalInputTokens,totalOutputTokens,totalThoughtTokens,totalCachedTokens,totalTokens,hasAnyTokenData,pricingConfigured,inputCostPerMillion:settings.inputCostPerMillion,outputCostPerMillion:settings.outputCostPerMillion,estimatedInputCost,estimatedOutputCost,estimatedTotalCost:estimatedInputCost===null||estimatedOutputCost===null?null:estimatedInputCost+estimatedOutputCost,byModel,recentActivity};
 }
}
