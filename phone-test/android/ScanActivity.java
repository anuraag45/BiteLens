package com.bitelens.phonetest;
import android.app.Activity;
import android.content.Intent;
import android.hardware.Camera;
import android.os.Bundle;
import android.graphics.*;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;

@SuppressWarnings("deprecation")
public final class ScanActivity extends Activity implements TextureView.SurfaceTextureListener {
 private Camera camera;
 private TextureView preview;
 private TextView status;
 private Button light;
 private final ExecutorService background=Executors.newSingleThreadExecutor();
 private final BarcodeReader reader=new BarcodeReader();
 private boolean active,done;
 private int width,height;
 private int px(int dp){return Math.round(dp*getResources().getDisplayMetrics().density);}
 private Button action(String text,View.OnClickListener handler){
  Button b=new Button(this);b.setText(text);b.setAllCaps(false);b.setOnClickListener(handler);b.setMinHeight(px(52));return b;
 }
 private TextView label(String text,int size){
  TextView t=new TextView(this);t.setText(text);t.setTextColor(Color.WHITE);t.setTextSize(size);t.setGravity(Gravity.CENTER);t.setPadding(px(12),px(16),px(12),px(16));return t;
 }
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  LinearLayout root=new LinearLayout(this);
  root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(22,61,50));
  root.addView(label("Scan a food barcode",22));
  preview=new TextureView(this);preview.setSurfaceTextureListener(this);
  root.addView(preview,new LinearLayout.LayoutParams(-1,0,1));
  status=label("Keep all the bars in view. Tap the preview to focus.",16);
  root.addView(status);
  LinearLayout bottom=new LinearLayout(this);
  bottom.setPadding(px(10),0,px(10),px(16));
  light=action("Light on",v->toggle());
  light.setEnabled(false);
  bottom.addView(light,new LinearLayout.LayoutParams(0,-2,1));
  bottom.addView(action("Type digits",v->finish()),new LinearLayout.LayoutParams(0,-2,1));
  root.addView(bottom);setContentView(root);
  preview.setOnClickListener(v->{if(camera!=null)try{camera.autoFocus((ok,c)->{if(c==camera)try{c.cancelAutoFocus();}catch(RuntimeException ignored){}});}catch(RuntimeException ignored){}});
 }
 private void toggle(){
  if(camera==null)return;
  try{
   Camera.Parameters p=camera.getParameters();
   boolean on=!"torch".equals(p.getFlashMode());
   p.setFlashMode(on?"torch":"off");camera.setParameters(p);
   light.setText(on?"Light off":"Light on");
  }catch(RuntimeException e){status.setText("Light unavailable. Move to a brighter spot.");}
 }
 private void open(){
  if(!active||done||camera!=null||!preview.isAvailable())return;
  try{
   int id=-1;Camera.CameraInfo info=new Camera.CameraInfo();
   for(int i=0;i<Camera.getNumberOfCameras();i++){Camera.getCameraInfo(i,info);if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK){id=i;break;}}
   if(id<0)throw new IllegalStateException();
   camera=Camera.open(id);
   Camera.Parameters p=camera.getParameters();
   Camera.Size best=null;
   for(Camera.Size size:p.getSupportedPreviewSizes()){
    if(best==null || Math.abs(size.width-1280)<Math.abs(best.width-1280))best=size;
   }
   width=best.width;height=best.height;
   p.setPreviewSize(width,height);p.setPreviewFormat(ImageFormat.NV21);
   List<String> modes=p.getSupportedFocusModes();
   if(modes.contains("continuous-picture"))p.setFocusMode("continuous-picture");
   else if(modes.contains("continuous-video"))p.setFocusMode("continuous-video");
   light.setEnabled(p.getSupportedFlashModes()!=null&&p.getSupportedFlashModes().contains("torch"));
   light.setText("Light on");
   camera.setParameters(p);
   int degrees=getWindowManager().getDefaultDisplay().getRotation()*90;
   int angle=(info.orientation-degrees+360)%360;
   camera.setDisplayOrientation(angle);
   float ratio=angle%180==0?(float)width/height:(float)height/width;
   float scale=ratio*preview.getHeight()/preview.getWidth();
   Matrix m=new Matrix();m.setScale(Math.min(scale,1f),Math.min(1/scale,1f),preview.getWidth()/2f,preview.getHeight()/2f);preview.setTransform(m);
   camera.setPreviewTexture(preview.getSurfaceTexture());camera.startPreview();
   next(camera);
  }catch(Exception e){fail();}
 }
 private void next(Camera c){
  if(c==null||camera!=c||!active||done)return;
  final int w=width,h=height;
  try{c.setOneShotPreviewCallback((frame,source)->{
   if(source!=camera||!active||done)return;
   background.execute(()->{
    String scanned=null;
    try{scanned=reader.read(frame,w,h);}catch(RuntimeException ignored){}
    final String result=scanned;
    runOnUiThread(()->{
     if(source!=camera||!active||done)return;
     if(result==null){preview.postDelayed(()->next(source),70);return;}
     done=true;setResult(RESULT_OK,new Intent().putExtra("digits",result));finish();
    });
   });
  });}catch(RuntimeException e){fail();}
 }
 private void fail(){done=true;setResult(RESULT_FIRST_USER);finish();}
 private void release(){
  Camera c=camera;camera=null;
  if(c!=null){try{c.stopPreview();}catch(RuntimeException ignored){}finally{c.release();}}
 }
 @Override protected void onResume(){super.onResume();active=true;open();}
 @Override protected void onPause(){active=false;release();super.onPause();}
 @Override protected void onDestroy(){background.shutdownNow();super.onDestroy();}
 public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h){open();}
 public void onSurfaceTextureUpdated(SurfaceTexture s){}
 public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){}
 public boolean onSurfaceTextureDestroyed(SurfaceTexture s){release();return true;}
}
