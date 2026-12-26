import { z } from 'zod';
const id = z.string().min(1).max(64);
export const subscriptionCategorySchema = z.strictObject({
  id, name: z.string().trim().min(1).max(100), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  disposition: z.enum(['essential','replaceable','cancel','neutral']),
});
export const subscriptionSchema = z.strictObject({
  id: z.uuid(), name: z.string().trim().min(1).max(200), amountMinor: z.number().int().nonnegative().max(100000000000),
  currency: z.enum(['SAR','USD']), rate: z.number().finite().positive().max(1000),
  cycle: z.enum(['monthly','yearly']), recurrence: z.enum(['recurring','one_time']),
  renewal: z.enum(['auto','manual']), status: z.enum(['active','paused','cancelled','expired']),
  nextDate: z.iso.date(), categoryId: id.nullable(), projectId: id.nullable(), specialistId: id.nullable(),
  reminderDays: z.number().int().min(0).max(365), paymentLabel: z.string().max(80).regex(/^[^0-9٠-٩۰-۹]*[0-9]{0,4}$/),
  managementUrl: z.string().max(1000).refine(v => !v || /^https?:\/\//i.test(v) && URL.canParse(v)),
  alternative: z.string().max(500), notes: z.string().max(2000),
});
export type Subscription = z.infer<typeof subscriptionSchema>;
export type SubscriptionCategory = z.infer<typeof subscriptionCategorySchema>;
export const statuses = {active:'نشط',paused:'متوقف',cancelled:'ملغى',expired:'منتهٍ'} as const;
export const defaultSubscriptionCategories: SubscriptionCategory[] = [
  {id:'subcat-essential',name:'ضروري للعمل',color:'#2563eb',disposition:'essential'},
  {id:'subcat-replaceable',name:'قابل للاستبدال',color:'#d97706',disposition:'replaceable'},
  {id:'subcat-cancel',name:'مرشح للإلغاء',color:'#dc2626',disposition:'cancel'},
];
export const daysUntil = (date: string, today: string) => Math.round((Date.parse(date)-Date.parse(today))/86400000);
export const subscriptionDue = (s: Subscription, today: string) => s.status === 'active' && daysUntil(s.nextDate,today) <= s.reminderDays;
export function subscriptionCosts(s: Subscription) {
  const sar = Math.round(s.amountMinor * (s.currency === 'USD' ? s.rate : 1));
  const annual = s.recurrence === 'one_time' ? 0 : s.cycle === 'monthly' ? sar*12 : sar;
  return { monthly: annual/12, annual, oneTime: s.recurrence === 'one_time' ? sar : 0 };
}
export function subscriptionTotals(rows: Subscription[], categories: SubscriptionCategory[], today: string) {
  return rows.filter(s=>s.status==='active').reduce((a,s)=>{
    const c=subscriptionCosts(s);
    const disposition=categories.find(x=>x.id===s.categoryId)?.disposition;
    return {active:a.active+1,monthly:a.monthly+c.monthly,annual:a.annual+c.annual,oneTime:a.oneTime+c.oneTime,
      due:a.due+Number(subscriptionDue(s,today)),savings:a.savings+(['cancel','replaceable'].includes(disposition||'')?c.annual:0)};
  },{active:0,monthly:0,annual:0,oneTime:0,due:0,savings:0});
}
export const money = (minor: number) => new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(minor/100);
export const taskIdForSubscription = (s: Subscription) => 'subtask-'+s.id+'-'+s.nextDate;
export function subscriptionCsv(rows: Subscription[], categories: SubscriptionCategory[], projects: {id:string;title:string}[], specialists: {id:string;name:string}[]) {
  const safe = (v: unknown) => {
    const s=String(v??'');
    return '"'+(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';
  };
  const header=['الخدمة','المبلغ الأصلي','العملة','سعر التحويل','الدورة','التكرار','التجديد','الحالة','الاستحقاق','التصنيف','المشروع','المختص','الشهري بالريال','السنوي بالريال','دفعة واحدة بالريال','التنبيه قبل (أيام)','وصف وسيلة الدفع','رابط الإدارة','البديل','الملاحظات'];
  return '\uFEFF'+[header,...rows.map(s=>{const c=subscriptionCosts(s);return [s.name,(s.amountMinor/100).toFixed(2),s.currency,s.currency==='SAR'?1:s.rate,s.cycle==='monthly'?'شهري':'سنوي',s.recurrence==='recurring'?'متكرر':'مرة واحدة',s.renewal==='auto'?'تلقائي':'يدوي',statuses[s.status],s.nextDate,categories.find(x=>x.id===s.categoryId)?.name,projects.find(x=>x.id===s.projectId)?.title,specialists.find(x=>x.id===s.specialistId)?.name,(c.monthly/100).toFixed(2),(c.annual/100).toFixed(2),(c.oneTime/100).toFixed(2),s.reminderDays,s.paymentLabel,s.managementUrl,s.alternative,s.notes];})].map(row=>row.map(safe).join(',')).join('\r\n');
}
