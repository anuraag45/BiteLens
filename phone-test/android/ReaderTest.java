package com.bitelens.phonetest;
import com.google.zxing.*;
import com.google.zxing.common.BitMatrix;
public class ReaderTest {
 public static void main(String[] args)throws Exception{
  BarcodeReader reader=new BarcodeReader();
  for(String code:new String[]{"8901491101837","3017620422003","4006381333931","96385074","036000291452","10012345000017"}){
   BarcodeFormat type=code.length()==8?BarcodeFormat.EAN_8:code.length()==12?BarcodeFormat.UPC_A:code.length()==14?BarcodeFormat.ITF:BarcodeFormat.EAN_13;
   int w=720,h=320;
   BitMatrix bars=new MultiFormatWriter().encode(code,type,w,h);
   byte[] normal=new byte[w*h],turned=new byte[w*h];
   for(int y=0;y<h;y++)for(int x=0;x<w;x++){
    byte value=(byte)(bars.get(x,y)?20:230);
    normal[y*w+x]=value;turned[x*h+h-1-y]=value;
   }
   for(int i=0;i<2;i++){
    String found=i==0?reader.read(normal,w,h):reader.read(turned,h,w);
    if(!code.equals(found))throw new AssertionError(code+" returned "+found);
   }
   System.out.println(code+" read both ways");
  }
 }
}
