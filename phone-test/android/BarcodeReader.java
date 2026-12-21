package com.bitelens.phonetest;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.oned.UPCEReader;
import java.util.*;

public final class BarcodeReader {
 private final MultiFormatReader reader=new MultiFormatReader();
 public BarcodeReader(){
  Map<DecodeHintType,Object> options=new EnumMap<>(DecodeHintType.class);
  options.put(DecodeHintType.POSSIBLE_FORMATS,Arrays.asList(BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,BarcodeFormat.UPC_A,BarcodeFormat.UPC_E,BarcodeFormat.ITF,BarcodeFormat.CODE_128));
  options.put(DecodeHintType.TRY_HARDER,Boolean.TRUE);
  reader.setHints(options);
 }
 private String decode(PlanarYUVLuminanceSource src){
  try{
   Result r=reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(src)));
   String text=r.getText();
   if(r.getBarcodeFormat()==BarcodeFormat.UPC_E)text=UPCEReader.convertUPCEtoUPCA(text);
   return text.matches("[0-9]{8}|[0-9]{12,14}")?text:null;
  }catch(NotFoundException missing){return null;}finally{reader.reset();}
 }
 public String read(byte[] nv21,int width,int height){
  if(nv21==null || nv21.length<width*height)return null;
  String result=decode(new PlanarYUVLuminanceSource(nv21,width,height,0,0,width,height,false));
  if(result!=null)return result;
  byte[] rotated=new byte[width*height];
  for(int y=0;y<height;y++)for(int x=0;x<width;x++)rotated[x*height+height-1-y]=nv21[y*width+x];
  return decode(new PlanarYUVLuminanceSource(rotated,height,width,0,0,height,width,false));
 }
}
