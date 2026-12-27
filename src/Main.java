package app.gridnote.personal;
import android.app.*;
import android.os.*;
import android.content.*;
import android.net.Uri;
import android.webkit.*;
import java.net.*;
import java.io.*;
public class Main extends Activity {
 WebView view;
 ValueCallback<Uri[]> file;
 String data;
 public void onCreate(Bundle b){
 super.onCreate(b);getWindow().getDecorView().setSystemUiVisibility(8192|16);
 view=new WebView(this);android.widget.FrameLayout root=new android.widget.FrameLayout(this);root.addView(view);setContentView(root);
 root.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i.consumeSystemWindowInsets();});
 WebSettings s=view.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
 view.setWebViewClient(new WebViewClient(){
 public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
 public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
 String name=r.getUrl().getLastPathSegment();
 if("gridnote.invalid".equals(r.getUrl().getHost())&&name!=null&&name.matches("index\\.html|app\\.js|jsQR\\.js|qrcode\\.js|style\\.css"))
 try{return new WebResourceResponse(name.endsWith("js")?"application/javascript":name.endsWith("css")?"text/css":"text/html","UTF-8",getAssets().open(name));}catch(Exception e){}
 return new WebResourceResponse("text/plain","UTF-8",null);
 }});
 view.setWebChromeClient(new WebChromeClient(){
 public void onPermissionRequest(PermissionRequest r){
  if("https".equals(r.getOrigin().getScheme()) && "gridnote.invalid".equals(r.getOrigin().getHost()) &&
     checkSelfPermission(android.Manifest.permission.CAMERA)==0 &&
     java.util.Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
    r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
  else r.deny();
 }
 public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
 if(file!=null)file.onReceiveValue(null);file=cb;
 startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),1);return true;}
 });
 view.addJavascriptInterface(new Bridge(),"Mobile");view.loadUrl("https://gridnote.invalid/index.html");
 }
 public void onBackPressed(){view.evaluateJavascript("window.closePanel && closePanel()",v->{if(!"true".equals(v))moveTaskToBack(true);});}
 public void onRequestPermissionsResult(int req,String[] permissions,int[] grants){
 super.onRequestPermissionsResult(req,permissions,grants);
 if(req==7)view.evaluateJavascript("cameraReady("+(grants.length>0&&grants[0]==0)+")",null);
 }
 public class Bridge{
 @JavascriptInterface public void scan(){
 runOnUiThread(()->{
 if(checkSelfPermission(android.Manifest.permission.CAMERA)==0)view.evaluateJavascript("cameraReady(true)",null);
 else requestPermissions(new String[]{android.Manifest.permission.CAMERA},7);
 });}
 @JavascriptInterface public void pair(String host,String content){post(host,content,"pairReply");}
 @JavascriptInterface public void save(String name,String str){
 runOnUiThread(()->{data=str;startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name),2);});}
 @JavascriptInterface public void send(String host,String content){post(host,content,"received");}
 private void post(String host,String content,String callback){
 new Thread(()->{
 String answer="";HttpURLConnection c=null;
 try{
 if(!host.matches("[A-Za-z0-9.-]{1,200}"))throw new IOException();
 c=(HttpURLConnection)new URL("http://"+host+":43861/grid").openConnection(Proxy.NO_PROXY);
 c.setInstanceFollowRedirects(false);c.setConnectTimeout(6000);c.setReadTimeout(20000);c.setDoOutput(true);c.setFixedLengthStreamingMode(content.length());
 try(OutputStream out=c.getOutputStream()){out.write(content.getBytes("US-ASCII"));}
 if(c.getResponseCode()==403)answer="denied";
 else if(c.getResponseCode()==200&&c.getContentLength()>30&&c.getContentLength()<=16777216){
 byte[] bytes=new byte[c.getContentLength()];try(DataInputStream in=new DataInputStream(c.getInputStream())){in.readFully(bytes);}
 String a=new String(bytes,"US-ASCII");if(a.matches("[a-zA-Z0-9+/=]+"))answer=a;}
 }catch(Exception e){}finally{if(c!=null)c.disconnect();}
 final String x=answer;runOnUiThread(()->view.evaluateJavascript(callback+"('"+x+"')",null));
 }).start();}
 }
 protected void onActivityResult(int req,int code,Intent i){
 super.onActivityResult(req,code,i);
 if(req==1&&file!=null){file.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(code,i));file=null;}
 if(req==2&&code==RESULT_OK&&i!=null){try(OutputStream o=getContentResolver().openOutputStream(i.getData())){o.write(data.getBytes("UTF-8"));o.flush();}catch(Exception e){android.widget.Toast.makeText(this,"保存失败",1).show();}}
 }
}


