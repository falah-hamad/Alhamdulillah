declare class QRCode {
 constructor(version:number,level:number);
 addData(s:string):void;
 make():void;
 getModuleCount():number;
 isDark(r:number,c:number):boolean;
}
export default QRCode;
