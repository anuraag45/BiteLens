package com.bitelens.phonetest;
import android.app.Activity;
import android.content.*;
import android.os.Bundle;
import android.net.Uri;
import android.util.Base64;
import android.webkit.*;
import android.security.keystore.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.security.KeyStore;
import java.nio.charset.StandardCharsets;
import java.io.*;
import java.util.*;

public final class DiaryActivity extends Activity {
 private static final String HOST="bitelens-phone-test.vercel.app";
 private static final String START="https://"+HOST+"/phone/index.html";
 private WebView view;
 private boolean scanning;
 private ValueCallback<Uri[]> picker;
 private PermissionRequest camera;
 private void grantVideo(){
  PermissionRequest request=camera;
  camera=null;
  if(request==null)return;
  if(checkSelfPermission("android.permission.CAMERA")==0 && START.equals(view.getUrl()))
   request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
  else request.deny();
 }
 private boolean local(Uri u){
  return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPort()==-1 && u.getUserInfo()==null;
 }
 @Override protected void onCreate(Bundle state){
  super.onCreate(state);
  view=new WebView(this);
  setContentView(view);
  WebSettings s=view.getSettings();
  s.setJavaScriptEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setCacheMode(WebSettings.LOAD_NO_CACHE);
  s.setMediaPlaybackRequiresUserGesture(false);
  view.addJavascriptInterface(new Vault(getSharedPreferences("diary",MODE_PRIVATE)),"BiteStore");
  view.addJavascriptInterface(new ScannerBridge(),"BiteScanner");
  view.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    Uri u=r.getUrl();
    if(local(u)){
     String path=u.getPath();
     if(!r.isForMainFrame() && path.matches("/product/([0-9]{8}|[0-9]{12,14})"))return product(path.substring(9));
     if(!r.isForMainFrame() && path.startsWith("/api/v1/"))return null;
     if(path.equals("/phone/index.html")||path.equals("/phone/app.js")||path.equals("/phone/phone.css")){
      try{return new WebResourceResponse(path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html","UTF-8",getAssets().open(path.substring(7)));}catch(IOException ignored){}
     }
    }
    return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
   }
  });
  view.setWebChromeClient(new WebChromeClient(){
   @Override public void onPermissionRequest(PermissionRequest request){
    if(camera!=null||!local(request.getOrigin())||!START.equals(view.getUrl())||
       !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)){
     request.deny();return;
    }
    camera=request;
    if(checkSelfPermission("android.permission.CAMERA")==0)grantVideo();
    else requestPermissions(new String[]{"android.permission.CAMERA"},19);
   }
   @Override public void onPermissionRequestCanceled(PermissionRequest request){
    if(camera==request)camera=null;
   }
   @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(picker!=null||!START.equals(v.getUrl()))return false;
    picker=callback;
    Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
    try{startActivityForResult(intent,20);}
    catch(RuntimeException e){picker=null;callback.onReceiveValue(null);}
    return true;
   }
  });
  view.loadUrl(START);
 }
 private WebResourceResponse response(int code,InputStream in){
  return new WebResourceResponse("application/json","UTF-8",code,code==200?"OK":"Lookup failed",Collections.singletonMap("Cache-Control","no-store"),in);
 }
 private WebResourceResponse product(String digits){
  javax.net.ssl.HttpsURLConnection conn=null;
  try{
   java.net.URL url=new java.net.URL("https://world.openfoodfacts.org/api/v2/product/"+digits+".json?fields=code,product_name,brands,nutriments,nutrition_data_per");
   conn=(javax.net.ssl.HttpsURLConnection)url.openConnection();
   conn.setConnectTimeout(6000);conn.setReadTimeout(8500);
   conn.setInstanceFollowRedirects(false);
   conn.setRequestProperty("User-Agent","BiteLens/3.0 (https://github.com/anuraag45/BiteLens)");
   int status=conn.getResponseCode();
   if(status!=200)return response(status==404?404:status==429?429:502,new ByteArrayInputStream(new byte[0]));
   try(InputStream in=conn.getInputStream()){
    ByteArrayOutputStream out=new ByteArrayOutputStream();
    byte[] buf=new byte[4096];int n;
    while((n=in.read(buf))!=-1){
     if(out.size()+n>512000)throw new IOException();
     out.write(buf,0,n);
    }
    return response(200,new ByteArrayInputStream(out.toByteArray()));
   }
  }catch(IOException e){return response(503,new ByteArrayInputStream(new byte[0]));}
  finally{if(conn!=null)conn.disconnect();}
 }
 public final class ScannerBridge{
  @JavascriptInterface public void start(){
   runOnUiThread(()->{
    if(scanning||isFinishing()||!START.equals(view.getUrl()))return;
    scanning=true;
    if(checkSelfPermission("android.permission.CAMERA")==0)launch();
    else requestPermissions(new String[]{"android.permission.CAMERA"},17);
   });
  }
 }
 private void launch(){
  try{startActivityForResult(new Intent(this,ScanActivity.class),18);}
  catch(RuntimeException e){deliver("unavailable");}
 }
 private void deliver(String value){
  scanning=false;
  view.evaluateJavascript("window.dispatchEvent(new CustomEvent('biteScan',{detail:"+org.json.JSONObject.quote(value)+"}))",null);
 }
 @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
  super.onRequestPermissionsResult(code,names,results);
  if(code==19)grantVideo();
  if(code==17){if(results.length>0&&results[0]==0)launch();else deliver("denied");}
 }
 @Override protected void onActivityResult(int code,int result,Intent data){
  super.onActivityResult(code,result,data);
  if(code==20&&picker!=null){
   Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
   ValueCallback<Uri[]> callback=picker;
   picker=null;
   callback.onReceiveValue(uri!=null&&"content".equals(uri.getScheme())&&START.equals(view.getUrl())?new Uri[]{uri}:null);
  }
  if(code==18){
   String digits=data==null?null:data.getStringExtra("digits");
   if(result==RESULT_OK && digits!=null)deliver(digits);
   else deliver(result==RESULT_CANCELED?"cancelled":"unavailable");
  }
 }
 @Override protected void onDestroy(){view.removeJavascriptInterface("BiteStore");view.destroy();super.onDestroy();}
 public static final class Vault {
  final SharedPreferences prefs;
  Vault(SharedPreferences p){prefs=p;}
  private SecretKey key() throws Exception {
   KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
   if(ks.containsAlias("BiteLensTest"))return (SecretKey)ks.getKey("BiteLensTest",null);
   KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");
   g.init(new KeyGenParameterSpec.Builder("BiteLensTest",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes("GCM").setEncryptionPaddings("NoPadding").setKeySize(256).build());
   return g.generateKey();
  }
  @JavascriptInterface public synchronized boolean save(String name,String data){
   try{
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE,key());cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
    String value=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+"."+Base64.encodeToString(cipher.doFinal(data.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
    return prefs.edit().putString(name,value).commit();
   }catch(Exception e){return false;}
  }
  @JavascriptInterface public synchronized String read(String name){
   try{
    String item=prefs.getString(name,null);if(item==null)return null;
    int i=item.indexOf('.');
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(item.substring(0,i),Base64.NO_WRAP)));
    cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
    return new String(cipher.doFinal(Base64.decode(item.substring(i+1),Base64.NO_WRAP)),StandardCharsets.UTF_8);
   }catch(Exception e){return null;}
  }
  @JavascriptInterface public synchronized void remove(String name){prefs.edit().remove(name).commit();}
 }
}
