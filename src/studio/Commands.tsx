import React from "react";
import {AlignLeft,AlignRight,AlignCenter,AlignJustify,ArrowDown,ArrowUp,ArrowLeft,ArrowRight,ImagePlus,Stamp,Signature,FileImage,Table2,TableProperties,Type,Heading,CaseSensitive,Calendar,Copy,Clipboard,Trash2,Lock,Unlock,Printer,FileText,Save,Palette,Barcode,QrCode,Minus,ArrowUpLeft,Square,Circle,Plus,Check,LayoutGrid,Columns,GripHorizontal,RotateCw,ScanLine,PanelTop,Settings2,SquareDashed,TextCursor,Layers,Eye,FileDown,Star,Share2,Paintbrush,AlignVerticalJustifyCenter} from "lucide-react";
import {tabNames,type Tab} from "./tabs";
const actions:Record<string,typeof Type>={
 "صورة":ImagePlus,"الشعار":FileImage,"ختم":Stamp,"توقيع":Signature,"جدول":Table2,"جدول البنود":TableProperties,
 "نص":Type,"عنوان":Heading,"مربع نص":CaseSensitive,"نسخ":Copy,"نسخ التنسيق":Paintbrush,"لصق":Clipboard,"حذف":Trash2,
 "يمين":AlignRight,"يسار":AlignLeft,"وسط":AlignCenter,"ضبط":AlignJustify,"أعلى":ArrowUp,"أسفل":ArrowDown,
 "↑":ArrowUp,"↓":ArrowDown,"←":ArrowLeft,"→":ArrowRight,"مستطيل":Square,"دائرة":Circle,"خط":Minus,
 "أفقي":Minus,"عمودي":GripHorizontal,"متقطع":SquareDashed,"مزدوج":GripHorizontal,"سهم":ArrowUpLeft,
 "تحريك يمين":ArrowRight,"تحريك يسار":ArrowLeft,"تكبير":Plus,"تصغير":Minus,"طبقات":Layers,"تنسيق":Palette,
 "باركود":Barcode,"رمز QR":QrCode,"التاريخ":Calendar,"نجمة":Star,"معاينة":Eye,"مشاركة":Share2,
 "PDF":FileDown,"PNG":ImagePlus,"قفل":Lock,"فتح القفل":Unlock,"دوران":RotateCw,"رمز":TextCursor,
 "توسيط":AlignVerticalJustifyCenter,"تحديد":ScanLine,"الأعمدة":Columns,"رأس الجدول":PanelTop,"طباعة":Printer
};
export function Glyph({name}:{name:string}){
 const Icon=actions[name]||(/حفظ/.test(name)?Save:/طباعة/.test(name)?Printer:/صورة|صور/.test(name)?ImagePlus:/شعار/.test(name)?FileImage:/توقيع/.test(name)?Signature:/ختم/.test(name)?Stamp:/تاريخ|وقت/.test(name)?Calendar:/جدول/.test(name)?Table2:/نص/.test(name)?Type:/حقل/.test(name)?LayoutGrid:/ملف|مستند/.test(name)?FileText:/تطبيق/.test(name)?Check:Settings2);
 return <Icon aria-hidden="true"/>
}
export function group(title:string,content:React.ReactNode){
 return <div key={title} className="ps-cluster" role="group" aria-label={title}><div className="ps-commands">{content}</div><small>{title}</small></div>
}
export const labelOf=(tab:Tab)=>tab==="التنسيق"?"الصفحة الرئيسية":tab==="إعداد الصفحة"?"تخطيط الصفحة":tab;
export const officeTabs=[0,4,3,11,1,2,5,6,7,8,9,10,12,13,14,15].map(i=>tabNames[i]);
