package app.gridnote.personal;

import android.Manifest;
import android.content.Intent;
import android.graphics.*;
import android.hardware.camera2.CameraCharacteristics;
import android.os.*;
import android.view.*;
import android.widget.*;
import androidx.activity.ComponentActivity;
import androidx.camera.camera2.interop.Camera2CameraInfo;
import androidx.camera.core.*;
import androidx.camera.core.Camera;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.nio.ByteBuffer;
import java.util.*;
import java.util.concurrent.*;

public final class Scanner extends ComponentActivity {
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final List<CameraInfo> lenses=new ArrayList<>();
    private final QRCodeReader reader=new QRCodeReader();
    private ProcessCameraProvider provider;
    private PreviewView preview;
    private TextView hint;
    private Button flash, change;
    private Camera camera;
    private int index;
    private volatile int generation;
    private long lastFrame;
    private boolean done;
    private int dp(int n){return Math.round(getResources().getDisplayMetrics().density*n);}
    private TextView text(String label,int size){
        TextView v=new TextView(this);
        v.setText(label);v.setTextSize(size);v.setTextColor(Color.WHITE);
        v.setGravity(Gravity.CENTER);v.setPadding(0,dp(8),0,dp(8));return v;
    }
    private Button button(LinearLayout row,String label,View.OnClickListener action){
        Button b=new Button(this);b.setText(label);b.setTextSize(14);b.setAllCaps(false);
        b.setOnClickListener(action);row.addView(b,new LinearLayout.LayoutParams(0,-2,1));return b;
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff102e32);root.setPadding(dp(14),dp(14),dp(14),dp(14));
        root.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(dp(14)+i.getSystemWindowInsetLeft(),dp(12)+i.getSystemWindowInsetTop(),
                dp(14)+i.getSystemWindowInsetRight(),dp(12)+i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        root.addView(text("扫描电脑配对码",21));
        hint=text("正在准备相机…",14);root.addView(hint);
        FrameLayout area=new FrameLayout(this);
        preview=new PreviewView(this);
        preview.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        preview.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        area.addView(preview);
        area.addView(new View(this){
            final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas c){
                float d=Math.min(getWidth(),getHeight())*.76f,l=(getWidth()-d)/2,t=(getHeight()-d)/2;
                pen.setStyle(Paint.Style.STROKE);pen.setColor(0xffbcf489);pen.setStrokeWidth(dp(3));
                for(int x:new int[]{1,-1})for(int y:new int[]{1,-1}){
                    float a=x==1?l:l+d,b=y==1?t:t+d;
                    c.drawLine(a,b,a+x*dp(26),b,pen);c.drawLine(a,b,a,b+y*dp(26),pen);
                }
            }
        });
        root.addView(area,new LinearLayout.LayoutParams(-1,0,1));
        preview.setOnTouchListener((v,e)->{
            if(e.getAction()==MotionEvent.ACTION_UP&&camera!=null){
                MeteringPoint pt=preview.getMeteringPointFactory().createPoint(e.getX(),e.getY());
                FocusMeteringAction a=new FocusMeteringAction.Builder(pt,FocusMeteringAction.FLAG_AF|FocusMeteringAction.FLAG_AE)
                    .setAutoCancelDuration(3,TimeUnit.SECONDS).build();
                if(camera.getCameraInfo().isFocusMeteringSupported(a)){
                    camera.getCameraControl().startFocusAndMetering(a);
                    Toast.makeText(this,"正在对焦",Toast.LENGTH_SHORT).show();
                }
            }
            return true;
        });
        root.addView(text("将二维码放入框内，轻点画面对焦",14));
        LinearLayout tools=new LinearLayout(this);root.addView(tools);
        change=button(tools,"切换镜头",v->choose());
        flash=button(tools,"打开补光",v->{
            if(camera!=null)camera.getCameraControl().enableTorch(!Integer.valueOf(TorchState.ON).equals(camera.getCameraInfo().getTorchState().getValue()));
        });
        change.setEnabled(false);flash.setEnabled(false);
        LinearLayout bottom=new LinearLayout(this);root.addView(bottom);
        button(bottom,"从图片识别",v->finishWith("image"));button(bottom,"返回",v->finish());
        setContentView(root);
        if(checkSelfPermission(Manifest.permission.CAMERA)==0)startCamera();
        else requestPermissions(new String[]{Manifest.permission.CAMERA},7);
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        super.onRequestPermissionsResult(code,names,grants);
        if(code!=7)return;
        if(grants.length>0&&grants[0]==0)startCamera();
        else hint.setText("未获得相机权限，可从图片识别或返回手动配对");
    }
    private String id(CameraInfo info){return Camera2CameraInfo.from(info).getCameraId();}
    private long score(CameraInfo info){
        Camera2CameraInfo meta=Camera2CameraInfo.from(info);
        Integer c=meta.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_COLOR_FILTER_ARRANGEMENT);
        android.util.Size size=meta.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE);
        long rank=info.getLensFacing()==CameraSelector.LENS_FACING_BACK?10000000000L:0;
        if(c!=null&&c>=0&&c<=3)rank+=3000000000L;
        if(info.hasFlashUnit())rank+=1000000000L;
        if(size!=null)rank+=(long)size.getWidth()*size.getHeight();
        return rank;
    }
    private String label(CameraInfo info){
        String facing=info.getLensFacing()==CameraSelector.LENS_FACING_FRONT?"前置":"后置";
        return facing+"镜头 "+id(info)+(info==lenses.get(0)?" · 推荐":"");
    }
    private void startCamera(){
        var future=ProcessCameraProvider.getInstance(this);
        future.addListener(()->{
            if(isDestroyed()||isFinishing())return;
            try{
                provider=future.get();lenses.addAll(provider.getAvailableCameraInfos());
                lenses.sort((a,b)->Long.compare(score(b),score(a)));
                if(lenses.isEmpty())throw new IllegalStateException();
                String preferred=getPreferences(0).getString("lens","");
                for(int i=0;i<lenses.size();i++)if(id(lenses.get(i)).equals(preferred))index=i;
                change.setEnabled(lenses.size()>1);
                bind(index,false);
            }catch(Exception ex){hint.setText("相机不可用，可从图片识别");}
        },ContextCompat.getMainExecutor(this));
    }
    private void choose(){
        String[] options=new String[lenses.size()];
        for(int i=0;i<options.length;i++)options[i]=label(lenses.get(i));
        new android.app.AlertDialog.Builder(this).setTitle("选择镜头").setSingleChoiceItems(options,index,
            (dialog,i)->{dialog.dismiss();bind(i,true);}).show();
    }
    private void bind(int i,boolean manual){
        int token=++generation;
        provider.unbindAll();camera=null;flash.setEnabled(false);flash.setText("打开补光");
        CameraInfo lens=lenses.get(i);
        try{
            Preview surface=new Preview.Builder().build();
            surface.setSurfaceProvider(preview.getSurfaceProvider());
            ImageAnalysis analysis=new ImageAnalysis.Builder()
                .setTargetResolution(new android.util.Size(1280,720))
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
            analysis.setAnalyzer(worker,img->analyze(img,token));
            camera=provider.bindToLifecycle(this,lens.getCameraSelector(),surface,analysis);
            index=i;hint.setText(label(lens));
            flash.setEnabled(lens.hasFlashUnit());
            lens.getTorchState().removeObservers(this);
            lens.getTorchState().observe(this,v->{if(token==generation)flash.setText(v==TorchState.ON?"关闭补光":"打开补光");});
            lens.getCameraState().removeObservers(this);
            lens.getCameraState().observe(this,state->{
                if(token!=generation)return;
                if(state.getError()!=null)hint.setText("此镜头不可用，请切换镜头或从图片识别");
                else if(state.getType()==CameraState.Type.OPEN){
                    hint.setText(label(lens));
                    if(manual)getPreferences(0).edit().putString("lens",id(lens)).apply();
                }
            });
        }catch(Exception e){hint.setText("无法打开此镜头，请切换镜头或从图片识别");}
    }
    private void analyze(ImageProxy img,int token){
        try{
            long now=SystemClock.elapsedRealtime();
            if(token!=generation||now-lastFrame<180)return;
            lastFrame=now;
            int w=img.getWidth(),h=img.getHeight();
            ImageProxy.PlaneProxy y=img.getPlanes()[0];
            ByteBuffer pixels=y.getBuffer().duplicate();
            int stride=y.getRowStride(),offset=pixels.position();
            byte[] data=new byte[w*h];
            for(int r=0;r<h;r++){pixels.position(offset+r*stride);pixels.get(data,r*w,w);}
            PlanarYUVLuminanceSource src=new PlanarYUVLuminanceSource(data,w,h,0,0,w,h,false);
            String value=reader.decode(new BinaryBitmap(new HybridBinarizer(src))).getText();
            if(value.matches("GridNote/1/[0-9.]{7,15}/[a-f0-9]{32}"))
                runOnUiThread(()->{if(token==generation)finishWith(value);});
        }catch(ReaderException|RuntimeException ignored){
            // The next frame may be sharper or contain a complete code.
        }finally{reader.reset();img.close();}
    }
    private void finishWith(String value){
        if(done||isFinishing()||isDestroyed())return;
        done=true;generation++;
        setResult(RESULT_OK,new Intent().putExtra("grid",value));finish();
    }
    @Override protected void onDestroy(){
        generation++;worker.shutdown();super.onDestroy();
    }
}
