import {tabs,tabNames,type Tab} from "./tabs";

export const sections=[
 {title:"القالب والصفحة",items:["ملف","إعداد الصفحة","الإطارات والخلفيات","التصميم والسمات"]},
 {title:"محتوى الفاتورة",items:["رأس المستند","بيانات المستند","الجداول","الإجماليات","التسديدات والأقساط","التذييل والتواقيع"]},
 {title:"تحرير العناصر",items:["إدراج","التنسيق","الترتيب والطبقات","الخصائص المتقدمة"]},
 {title:"مراجعة وطباعة",items:["العرض والمعاينة","الطباعة والتصدير"]}
] satisfies {title:string;items:Tab[]}[];

const aliases:Record<string,string>={
 "الرموز":"باركود كود رمز QR barcode",
 "الشعار":"لوغو لوجو logo صورة المحل",
 "حجم الورقة":"حراري حرارية وصل A4 A5 58 80 قياس",
 "تنزيل ومشاركة":"PDF PNG ارسال تصدير",
 "الخصومات":"خصم صافي",
 "التسديد":"المدفوع المسدد الباقي المتبقي الواصل",
 "التفقيط":"كتابة المبلغ بالحروف",
 "الأعمدة":"عمود عنوان عرض ترتيب اخفاء الوحدة",
 "الإصدارات":"استعادة مسودة نسخ سابقة",
 "الاستيراد والتصدير":"JSON",
 "التواقيع":"توقيع",
 "الخط":"حجم النص لون الكتابة",
 "إطار الصفحة":"برواز",
 "الصور":"ختم صورة",
 "الأبعاد":"طول عرض ارتفاع",
 "الإظهار الشرطي":"شروط ظهور",
 "العلامة المائية":"شفافية watermark",
 "قفل وإخفاء":"اخفاء عنصر تثبيت"
};
const normalize=(v:string)=>v.toLowerCase().replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/[\u0640\u064B-\u065F]/g,"").trim();
export function searchTools(query:string){
 const parts=normalize(query).split(/\s+/);
 return tabNames.flatMap(tab=>tabs[tab].map(sub=>({tab,sub})))
 .filter(({tab,sub})=>{
  const words=normalize([tab,sub,aliases[sub]||""].join(" "));
  return parts.every(p=>words.includes(p))
 });
}
