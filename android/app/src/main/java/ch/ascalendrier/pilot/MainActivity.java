package ch.ascalendrier.pilot;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.view.WindowInsets;
import android.view.View;
import android.view.Gravity;
import android.graphics.drawable.GradientDrawable;
import android.content.res.ColorStateList;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.util.UUID;

public class MainActivity extends Activity {
 private static final String SITE="https://scharnold72-max.github.io/planning-chauffeurs/";
 private WebView web;
 private boolean pdfLoading=false;
 private File pendingPdf;
 private static final int SAVE_PDF=131, PICK_DOCUMENT=133;
 private ValueCallback<Uri[]> documentCallback;
 private boolean multipleDocuments;
 private boolean canPickDocument(){
  if(!ready||isFinishing()||isDestroyed()||web==null||web.getUrl()==null)return false;
  Uri u=Uri.parse(web.getUrl());
  return trusted(u)&&(u.getPort()==-1||u.getPort()==443);
 }
 private void finishDocument(Uri[] files){
  ValueCallback<Uri[]> callback=documentCallback;
  documentCallback=null;
  multipleDocuments=false;
  if(callback!=null)callback.onReceiveValue(files);
 }
 private void returnDocuments(Intent data){
  java.util.ArrayList<Uri> files=new java.util.ArrayList<>();
  try{
   if(data!=null&&canPickDocument()){
    ClipData clip=data.getClipData();
    int count=clip==null?1:clip.getItemCount();
    for(int i=0;i<count;i++){
     Uri u=clip==null?data.getData():clip.getItemAt(i).getUri();
     if(u==null||!"content".equals(u.getScheme())||u.getAuthority()==null||
        u.getAuthority().startsWith(getPackageName())||files.contains(u))continue;
     files.add(u);
     if(!multipleDocuments)break;
    }
   }
  }catch(RuntimeException e){files.clear();}
  finishDocument(files.isEmpty()?null:files.toArray(new Uri[0]));
 }
 private static final int LOCATION_REQUEST=132;
 private GeolocationPermissions.Callback locationCallback;
 private String locationOrigin;
 private boolean locationRequestInFlight=false;
 private TextView status;
 private AlertDialog permissionsDialog;
 private LinearLayout permissionsBox;
 private String syncState="En attente de synchronisation";
 private void paintStatus(){if(status==null)return;boolean enabled=ReminderReceiver.prefs(this).getBoolean("enabled",false);boolean ok=syncState.endsWith("synchronisés");status.setVisibility(enabled&&!ok?View.VISIBLE:View.GONE);status.setText("Synchronisation des rappels : "+syncState);}

 private final Handler handler=new Handler(Looper.getMainLooper());
 private boolean active=false;
 private boolean ready=false;
 private final Runnable tick=new Runnable(){public void run(){if(!active)return; sync(); handler.postDelayed(this,5000);}};
 @Override public void onCreate(Bundle b){
 super.onCreate(b);
 if(b!=null&&b.getString("pendingPdf")!=null)pendingPdf=new File(b.getString("pendingPdf"));
 LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
 layout.setBackgroundColor(0xffedf2f7);
 getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
 web=new WebView(this);layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);layout.setOnApplyWindowInsetsListener((v,insets)->{if(Build.VERSION.SDK_INT>=30){android.graphics.Insets s=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());v.setPadding(s.left,s.top,s.right,s.bottom);}else{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());}return insets;});layout.requestApplyInsets();
 web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
 web.getSettings().setUserAgentString(web.getSettings().getUserAgentString()+" ASCalendrierAndroid/2.5");
 web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
 web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
 web.getSettings().setGeolocationEnabled(true);
 web.setWebChromeClient(new WebChromeClient(){
  @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
   if(view!=web||!canPickDocument()||documentCallback!=null){callback.onReceiveValue(null);return true;}
   documentCallback=callback;
   multipleDocuments=params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE;
   String accepts=java.util.Arrays.toString(params.getAcceptTypes()).toLowerCase(java.util.Locale.ROOT);
   String type=accepts.contains("pdf")?"application/pdf":accepts.contains("image/")?"image/*":"*/*";
   Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
     .setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
     .putExtra(Intent.EXTRA_ALLOW_MULTIPLE,multipleDocuments);
   try{startActivityForResult(open,PICK_DOCUMENT);}
   catch(RuntimeException e){
    finishDocument(null);
    Toast.makeText(MainActivity.this,"Impossible d’ouvrir le sélecteur de fichiers.",Toast.LENGTH_LONG).show();
   }
   return true;
  }
  @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){
   if(!trustedLocation(origin)||isFinishing()||isDestroyed()){callback.invoke(origin,false,false);return;}
   if(hasLocationPermission()){callback.invoke(origin,true,false);return;}
   finishLocation(false);
   locationOrigin=origin;locationCallback=callback;
   requestLocationPermission();
  }
  @Override public void onGeolocationPermissionsHidePrompt(){finishLocation(false);}
 });
 GeolocationPermissions.getInstance().clear("https://scharnold72-max.github.io");
 web.setWebViewClient(new WebViewClient(){
 @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if(!r.isForMainFrame())return false;Uri u=r.getUrl();String path=u.getPath();if(trusted(u)&&path!=null&&path.startsWith("/planning-chauffeurs/__android__/")){if(v.getUrl()!=null&&trusted(Uri.parse(v.getUrl()))&&active){if(path.equals("/planning-chauffeurs/__android__/settings"))settings();else if(path.equals("/planning-chauffeurs/__android__/permissions"))showPermissions();else if(path.equals("/planning-chauffeurs/__android__/pdf"))receivePdf(u.getQueryParameter("id"));}return true;}if(trusted(u))return false;try{if("https".equals(u.getScheme()))startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}return true;}
 @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){ready=false;finishDocument(null);finishLocation(false);}
 @Override public void onPageCommitVisible(WebView v,String url){ready=trusted(Uri.parse(url));installHourInput();sync();}
 @Override public void onPageFinished(WebView v,String url){ready=trusted(Uri.parse(url));installHourInput();sync();}
 });
 web.loadUrl(SITE+"?android=25"); ReminderReceiver.channels(this);
 }
 @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){super.onRequestPermissionsResult(requestCode,permissions,results);if(requestCode==1)refreshPermissions();if(requestCode==LOCATION_REQUEST){locationRequestInFlight=false;finishLocation(hasLocationPermission());refreshPermissions();}}
 private boolean hasLocationPermission(){return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
 private boolean trustedLocation(String origin){
  if(origin==null||web==null||web.getUrl()==null||!trusted(Uri.parse(web.getUrl())))return false;
  return "https://scharnold72-max.github.io".equals(origin)||"https://scharnold72-max.github.io:443".equals(origin);
 }
 private void requestLocationPermission(){
  if(locationRequestInFlight)return;
  locationRequestInFlight=true;
  try{requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},LOCATION_REQUEST);}
  catch(Exception e){locationRequestInFlight=false;finishLocation(false);}
 }
 private void finishLocation(boolean allow){
  GeolocationPermissions.Callback callback=locationCallback;
  String origin=locationOrigin;
  locationCallback=null;locationOrigin=null;
  if(callback!=null)callback.invoke(origin,allow&&trustedLocation(origin),false);
 }
 private void locationSettings(){
  openSetting(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,true);
 }
 private void installHourInput(){if(ready&&web!=null&&web.getUrl()!=null&&trusted(Uri.parse(web.getUrl())))web.evaluateJavascript("(()=>{if(window.__asHourInputV15)return;window.__asHourInputV15=true;\nconst selector='input[type=\"text\"][inputmode=\"numeric\"][placeholder=\"00:00\"][data-k=\"start\"],input[type=\"text\"][inputmode=\"numeric\"][placeholder=\"00:00\"][data-k=\"end\"]';\nfunction format(v,finish){const s=String(v).trim();if(!/^[0-9:.hH,]*$/.test(s))return v;\nlet m=/^([0-9]{1,2})[:.hH,]([0-9]{0,2})$/.exec(s);\nif(m)return (finish&&m[2].length===2?m[1].padStart(2,'0'):m[1])+':'+m[2];\nif(/^[0-9]{3,4}$/.test(s)){if(finish&&s.length===3)return '0'+s[0]+':'+s.slice(1);return s.slice(0,2)+':'+s.slice(2);}\nreturn s;}\nfunction apply(e,finish){const el=e.target;if(!el.matches||!el.matches(selector)||e.isComposing)return;const old=el.value;\nconst next=format(old,finish);if(next===old)return;const pos=el.selectionStart;el.value=next;if(!finish&&pos!==null){const digits=(old.slice(0,pos).match(/[0-9]/g)||[]).length;let p=0,n=0;while(p<next.length&&n<digits){if(/[0-9]/.test(next[p]))n++;p++;}if(pos===old.length)p=next.length;try{el.setSelectionRange(p,p);}catch(_){}}\n}\ndocument.addEventListener('input',e=>apply(e,false),true);document.addEventListener('focusout',e=>apply(e,true),true);\n})()",null);}
 private boolean trusted(Uri u){return "https".equals(u.getScheme())&&"scharnold72-max.github.io".equals(u.getHost())&&u.getPath()!=null&&u.getPath().startsWith("/planning-chauffeurs/");}
 @Override protected void onResume(){super.onResume();paintStatus();refreshPermissions();active=true;handler.removeCallbacks(tick);handler.post(tick);}
 @Override protected void onPause(){active=false;handler.removeCallbacks(tick);super.onPause();}
 @Override protected void onDestroy(){finishDocument(null);finishLocation(false);handler.removeCallbacks(tick);super.onDestroy();}
 private void pdfError(String message){pdfLoading=false;Toast.makeText(this,message,Toast.LENGTH_LONG).show();}
 private void receivePdf(String token){
  if(pdfLoading||token==null||!token.matches("[a-f0-9]{32}"))return;
  pdfLoading=true;
  web.evaluateJavascript("window.asNativePdfMeta?window.asNativePdfMeta("+JSONObject.quote(token)+"):null",v->{
   try{JSONObject m=new JSONObject(v);int length=m.getInt("length");if(length<8||length>7000000)throw new IOException();
    String name=m.optString("name","Carte-agent.pdf").replaceAll("[^\\p{L}\\p{N} ._()-]","_").trim();
    if(name.length()>100)name=name.substring(0,100);
    if(name.isEmpty()||name.startsWith("."))name="Carte-agent.pdf";
    if(!name.toLowerCase(java.util.Locale.ROOT).endsWith(".pdf"))name+=".pdf";
    readPdfChunk(token,name,length,new StringBuilder(length),0);
   }catch(Exception e){pdfError("PDF indisponible. Réessayez.");}
  });
 }
 private void readPdfChunk(String token,String name,int length,StringBuilder out,int offset){
  if(web==null||web.getUrl()==null||!trusted(Uri.parse(web.getUrl()))){pdfError("Ouverture interrompue.");return;}
  if(offset>=length){
   web.evaluateJavascript("window.asNativePdfClear&&window.asNativePdfClear("+JSONObject.quote(token)+")",null);
   new Thread(()->{
    try{byte[] bytes=android.util.Base64.decode(out.toString(),android.util.Base64.DEFAULT);
     if(bytes.length<5||bytes.length>5*1024*1024||bytes[0]!='%'||bytes[1]!='P'||bytes[2]!='D'||bytes[3]!='F'||bytes[4]!='-')throw new IOException();
     File root=PrivatePdfProvider.root(this);
     File[] old=root.listFiles();if(old!=null)for(File d:old)if(d.isDirectory()&&System.currentTimeMillis()-d.lastModified()>86400000L){File[] files=d.listFiles();if(files!=null)for(File x:files)x.delete();d.delete();}
     File dir=new File(root,UUID.randomUUID().toString());if(!dir.mkdirs())throw new IOException();
     File f=new File(dir,name);try(FileOutputStream stream=new FileOutputStream(f)){stream.write(bytes);}
     runOnUiThread(()->{pdfLoading=false;if(!isFinishing()&&!isDestroyed())pdfActions(f);});
    }catch(Exception ex){runOnUiThread(()->pdfError("Impossible de préparer ce PDF."));}
   }).start();return;
  }
  int count=Math.min(131072,length-offset);
  web.evaluateJavascript("window.asNativePdfChunk?window.asNativePdfChunk("+JSONObject.quote(token)+","+offset+","+count+"):null",v->{
   try{Object value=new JSONTokener(v).nextValue();if(!(value instanceof String)||((String)value).length()!=count)throw new IOException();out.append((String)value);readPdfChunk(token,name,length,out,offset+count);}
   catch(Exception e){pdfError("Transfert du PDF interrompu. Réessayez.");}
  });
 }
 private void pdfActions(File f){
  new AlertDialog.Builder(this).setTitle("Carte d’agent").setMessage(f.getName())
   .setNegativeButton("Fermer",null)
   .setNeutralButton("Télécharger",(d,w)->savePdf(f))
   .setPositiveButton("Ouvrir",(d,w)->openPdf(f)).show();
 }
 private void openPdf(File f){
  Uri uri=new Uri.Builder().scheme("content").authority(getPackageName()+".agentpdf").appendPath(f.getParentFile().getName()).appendPath(f.getName()).build();
  Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
  i.setClipData(ClipData.newRawUri(f.getName(),uri));
  try{startActivity(i);}catch(ActivityNotFoundException e){new AlertDialog.Builder(this).setTitle("Lecteur PDF indisponible").setMessage("Enregistrez la carte d’agent dans vos fichiers.").setNegativeButton("Annuler",null).setPositiveButton("Télécharger",(d,w)->savePdf(f)).show();}
 }
 private void savePdf(File f){
  pendingPdf=f;Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf").putExtra(Intent.EXTRA_TITLE,f.getName());
  try{startActivityForResult(i,SAVE_PDF);}catch(Exception e){pendingPdf=null;Toast.makeText(this,"Enregistrement indisponible.",Toast.LENGTH_LONG).show();}
 }
 @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);if(pendingPdf!=null)b.putString("pendingPdf",pendingPdf.getAbsolutePath());}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);
  if(request==PICK_DOCUMENT){returnDocuments(result==RESULT_OK?data:null);return;}
  if(request!=SAVE_PDF)return;File f=pendingPdf;pendingPdf=null;
  if(result!=RESULT_OK||data==null||data.getData()==null||f==null)return;
  Uri dest=data.getData();new Thread(()->{try{
   if(!f.getCanonicalPath().startsWith(PrivatePdfProvider.root(this).getCanonicalPath()+File.separator))throw new IOException();
   try(InputStream in=new FileInputStream(f);OutputStream out=getContentResolver().openOutputStream(dest,"wt")){if(out==null)throw new IOException();byte[] buffer=new byte[32768];int n;while((n=in.read(buffer))!=-1)out.write(buffer,0,n);}
   runOnUiThread(()->Toast.makeText(this,"Carte d’agent enregistrée.",Toast.LENGTH_LONG).show());
  }catch(Exception e){runOnUiThread(()->Toast.makeText(this,"Erreur d’enregistrement du PDF.",Toast.LENGTH_LONG).show());}}).start();
 }
 private void openSetting(String action,boolean packageUri){
  try{Intent i=new Intent(action);if(packageUri)i.setData(Uri.parse("package:"+getPackageName()));startActivity(i);}
  catch(Exception e){try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(Exception ignored){}}
 }
 private int themeFrame=0xffedf2f7,themePanel=0xffffffff,themeField=0xffe8eff6,themeInk=0xff173b5e,themeMuted=0xff526a80,themeBorder=0xffcedbe8,themeAccent=0xff245b91;
 private long nextServiceAt=0;
 private int color(String value,int fallback){try{return android.graphics.Color.parseColor(value.trim());}catch(Exception ignored){return fallback;}}
 private int onAccent(){double l=android.graphics.Color.luminance(themeAccent);return l>.42?0xff14263a:0xffffffff;}
 private void palette(Runnable after){
  if(web==null||web.getUrl()==null||!trusted(Uri.parse(web.getUrl()))){after.run();return;}
  web.evaluateJavascript("(()=>{let d=getComputedStyle(document.documentElement),p={};for(let k of ['menu','panel','day','ink','muted','line','accent'])p[k]=d.getPropertyValue('--unified-'+k).trim();try{let s=window.asAndroidReminderSnapshot();p.next=Math.min(...s.items.filter(x=>x.kind==='work').map(x=>x.t));}catch(e){}return JSON.stringify(p)})()",value->{
   try{Object decoded=new JSONTokener(value).nextValue();if(decoded instanceof String){JSONObject t=new JSONObject((String)decoded);
    themeFrame=color(t.optString("menu"),themeFrame);themePanel=color(t.optString("panel"),themePanel);themeField=color(t.optString("day"),themeField);
    themeInk=color(t.optString("ink"),themeInk);themeMuted=color(t.optString("muted"),themeMuted);themeBorder=color(t.optString("line"),themeBorder);themeAccent=color(t.optString("accent"),themeAccent);nextServiceAt=t.optLong("next",0);
   }}catch(Exception ignored){}
   if(active&&!isFinishing())after.run();
  });
 }
 private int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
 private GradientDrawable bg(int fill,int border,float radius){GradientDrawable g=new GradientDrawable();g.setColor(fill);g.setCornerRadius(dp(radius));if(border!=0)g.setStroke(dp(1),border);return g;}
 private LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
 private TextView text(String value,int sp,int color,boolean bold){TextView t=new TextView(this);t.setText(value);t.setTextSize(sp);t.setTextColor(color==0xffa52a2a||color==0xffa05b16?color:color==themeMuted||color==0xff526a80||color==0xff405a72||color==0xff64788b?themeMuted:themeInk);if(bold)t.setTypeface(android.graphics.Typeface.DEFAULT,android.graphics.Typeface.BOLD);return t;}
 private Button action(String label,Runnable click,boolean primary){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(13);b.setTextColor(primary?onAccent():themeInk);b.setBackground(bg(primary?themeAccent:themeField,primary?0:themeBorder,12));b.setElevation(0);b.setStateListAnimator(null);b.setMinHeight(dp(44));b.setMinimumHeight(dp(44));b.setPadding(dp(8),dp(7),dp(8),dp(7));b.setOnClickListener(v->click.run());return b;}
 private void space(LinearLayout l,int h){View v=new View(this);l.addView(v,new LinearLayout.LayoutParams(1,dp(h)));}
 private void pair(LinearLayout l,View a,View b){LinearLayout r=new LinearLayout(this);r.setOrientation(LinearLayout.HORIZONTAL);r.setGravity(Gravity.TOP);LinearLayout.LayoutParams x=new LinearLayout.LayoutParams(0,-2,1);x.setMargins(0,0,dp(5),dp(8));r.addView(a,x);LinearLayout.LayoutParams y=new LinearLayout.LayoutParams(0,-2,1);y.setMargins(dp(5),0,0,dp(8));r.addView(b,y);l.addView(r,new LinearLayout.LayoutParams(-1,-2));}
 private void full(LinearLayout l,View v){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=dp(8);l.addView(v,p);}
 private LinearLayout section(LinearLayout parent,String title){LinearLayout card=column();card.setPadding(dp(16),dp(15),dp(16),dp(12));card.setBackground(bg(themePanel,themeBorder,18));if(!title.isEmpty()){TextView h=text(title,16,0xff213e59,true);full(card,h);}LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=dp(14);parent.addView(card,p);return card;}
 private Switch toggle(String title,boolean value){Switch sw=new Switch(this);sw.setText(title);sw.setTextSize(14);sw.setTextColor(themeInk);sw.setChecked(value);sw.setMinHeight(dp(44));sw.setThumbTintList(new ColorStateList(new int[][]{new int[]{android.R.attr.state_checked},new int[]{}},new int[]{themeAccent,themeMuted}));sw.setTrackTintList(new ColorStateList(new int[][]{new int[]{android.R.attr.state_checked},new int[]{}},new int[]{themeBorder,themeField}));return sw;}
 private void pairFields(LinearLayout l,DurationField a,DurationField b){
  a.label.setMinLines(2);b.label.setMinLines(2);pair(l,a,b);a.post(()->{int h=Math.max(a.label.getHeight(),b.label.getHeight());if(h>0){a.label.setMinHeight(h);b.label.setMinHeight(h);}});
 }
 private class DurationField extends LinearLayout{
  final TextView label;final Button fieldButton;final boolean optional;int amount;Runnable onChanged;
  DurationField(String title,int value,boolean opt){
   super(MainActivity.this);optional=opt;amount=Math.max(0,Math.min(1440,value));setOrientation(VERTICAL);
   label=text(title,13,themeMuted,false);label.setPadding(0,0,0,dp(7));addView(label,new LinearLayout.LayoutParams(-1,-2));
   fieldButton=action(display(),()->pick(),false);fieldButton.setTextSize(24);fieldButton.setTypeface(android.graphics.Typeface.DEFAULT,android.graphics.Typeface.BOLD);
   fieldButton.setBackground(bg(themeField,themeBorder,12));fieldButton.setContentDescription(title+" "+display());
   addView(fieldButton,new LinearLayout.LayoutParams(-1,dp(58)));
  }
  private String display(){return String.format(java.util.Locale.ROOT,"%02d:%02d",amount/60,amount%60);}
  private void pick(){
   LinearLayout body=column();final AlertDialog[] d={null};
   NumberPicker hh=new NumberPicker(MainActivity.this),mm=new NumberPicker(MainActivity.this);
   hh.setMinValue(0);hh.setMaxValue(24);hh.setWrapSelectorWheel(false);hh.setFormatter(v->String.format(java.util.Locale.ROOT,"%02d",v));hh.setValue(amount/60);
   mm.setMinValue(0);mm.setMaxValue(59);mm.setWrapSelectorWheel(true);mm.setFormatter(v->String.format(java.util.Locale.ROOT,"%02d",v));mm.setValue(amount%60);
   hh.setDescendantFocusability(NumberPicker.FOCUS_BLOCK_DESCENDANTS);mm.setDescendantFocusability(NumberPicker.FOCUS_BLOCK_DESCENDANTS);
   if(Build.VERSION.SDK_INT>=29){hh.setTextColor(themeInk);mm.setTextColor(themeInk);}
   hh.setOnValueChangedListener((picker,old,n)->{if(n==24)mm.setValue(0);mm.setEnabled(n<24);});mm.setEnabled(hh.getValue()<24);
   pair(body,text("Heures",13,themeMuted,true),text("Minutes",13,themeMuted,true));
   pair(body,hh,mm);
   d[0]=sheet("Choisir la durée",label.getText().toString(),body,false,()->{
    amount=hh.getValue()*60+(hh.getValue()==24?0:mm.getValue());
    fieldButton.setText(display());fieldButton.setContentDescription(label.getText()+" "+display());d[0].dismiss();if(onChanged!=null)onChanged.run();
   });
  }
  int value(){return amount;}
  @Override public void setEnabled(boolean on){super.setEnabled(on);if(fieldButton!=null)fieldButton.setEnabled(on);setAlpha(on?1f:.5f);}
 }
 private DurationField field(String label,int value,boolean optional,DurationField[] result,int ix){DurationField d=new DurationField(label,value,optional);result[ix]=d;return d;}
 private AlertDialog sheet(String title,String subtitle,LinearLayout body,boolean scrollable,Runnable save){AlertDialog d=new AlertDialog.Builder(this).create();LinearLayout frame=column();frame.setPadding(dp(16),dp(18),dp(16),dp(14));frame.setBackground(bg(themeFrame,0,24));LinearLayout bar=new LinearLayout(this);bar.setGravity(Gravity.CENTER_VERTICAL);TextView heading=text(title,21,0xff173b5e,true);bar.addView(heading,new LinearLayout.LayoutParams(0,-2,1));Button close=action("×",()->d.dismiss(),false);close.setTextSize(22);close.setContentDescription("Fermer");bar.addView(close,new LinearLayout.LayoutParams(dp(42),dp(42)));frame.addView(bar);TextView sub=text(subtitle,12,0xff526a80,false);full(frame,sub);
 if(scrollable){ScrollView sc=new ScrollView(this);sc.setFillViewport(false);sc.setClipToPadding(false);sc.setPadding(0,dp(8),0,dp(8));sc.setVerticalScrollBarEnabled(false);sc.addView(body);frame.addView(sc,new LinearLayout.LayoutParams(-1,0,1));}else{frame.addView(body,new LinearLayout.LayoutParams(-1,-2));}
 space(frame,12);if(save!=null){pair(frame,action("Annuler",()->d.dismiss(),false),action("Enregistrer",save,true));}else full(frame,action("Fermer",()->d.dismiss(),true));
 d.setView(frame,0,0,0,0);d.show();if(d.getWindow()!=null){d.getWindow().setBackgroundDrawableResource(android.R.color.transparent);android.util.DisplayMetrics m=getResources().getDisplayMetrics();d.getWindow().setLayout(Math.min(m.widthPixels-dp(20),dp(540)),scrollable?(int)(m.heightPixels*.90f):-2);d.getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);}return d;}
 private void showReminderMenu(){LinearLayout body=column();final AlertDialog[] d={null};full(body,action("Réglages des rappels  ›",()->{d[0].dismiss();settings();},false));full(body,action("Autorisations Android  ›",()->{d[0].dismiss();showPermissions();},false));d[0]=sheet("Rappels","Alarmes, voix et minuteurs",body,false,null);}
 private Button permissionCard(String title,Boolean ok,Runnable action){Button b=action((ok==null?"À vérifier":ok?"✓ Autorisé":"! À autoriser")+"\n"+title,action,false);b.setMinHeight(dp(76));b.setMinimumHeight(dp(76));b.setTextColor(ok==null?0xff405a72:ok?0xff13734b:0xffa52a2a);return b;}
 private void notificationSettings(){if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},1);return;}startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));}
 private void refreshPermissions(){
 if(permissionsBox==null||permissionsDialog==null||!permissionsDialog.isShowing())return;permissionsBox.removeAllViews();
 pair(permissionsBox,permissionCard("Notifications",getSystemService(NotificationManager.class).areNotificationsEnabled(),()->notificationSettings()),permissionCard("Alarmes exactes",Build.VERSION.SDK_INT<31||getSystemService(AlarmManager.class).canScheduleExactAlarms(),()->{if(Build.VERSION.SDK_INT>=31)openSetting(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,true);}));
 pair(permissionsBox,permissionCard("Affichage flottant",Settings.canDrawOverlays(this),()->openSetting(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,true)),permissionCard("Réveil plein écran",WakeAlarmService.fullScreenAllowed(this),()->{if(Build.VERSION.SDK_INT>=34)openSetting(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,true);else notificationSettings();}));
 full(permissionsBox,permissionCard("Localisation · déplacements",hasLocationPermission(),()->locationSettings()));
 status=text("",12,0xffa05b16,false);full(permissionsBox,status);paintStatus();
 }
 private void showPermissions(){palette(()->permissionsPage());}
 private void permissionsPage(){permissionsBox=column();permissionsDialog=sheet("Autorisations Android","Autorisations nécessaires aux rappels, au minuteur et aux déplacements.",permissionsBox,true,null);refreshPermissions();}
 private void testTimer(boolean overlay){if(overlay&&!Settings.canDrawOverlays(this)){Toast.makeText(this,"Autorisez l’affichage flottant.",Toast.LENGTH_LONG).show();return;}try{startForegroundService(new Intent(this,FloatingTimerService.class).putExtra("testUntil",System.currentTimeMillis()+120000L));if(!overlay)Toast.makeText(this,"Verrouillez puis rallumez l’écran.",Toast.LENGTH_LONG).show();}catch(Exception ex){Toast.makeText(this,"Test indisponible",Toast.LENGTH_LONG).show();}}
 private void showNextReminders(){
  LinearLayout body=column();long now=System.currentTimeMillis();java.text.SimpleDateFormat fmt=new java.text.SimpleDateFormat("EEE dd.MM · HH:mm",java.util.Locale.FRANCE);
  try{JSONArray items=new JSONArray(ReminderReceiver.prefs(this).getString("items","[]"));
 for(String title:new String[]{"Réveil","Départ du domicile"}){
  JSONObject next=null;for(int i=0;i<items.length();i++){JSONObject x=items.getJSONObject(i);if(!title.equals(x.optString("title"))||x.optLong("at")<=now)continue;if(next==null||x.optLong("at")<next.optLong("at"))next=x;}
  LinearLayout card=section(body,title);full(card,text(next==null?"Aucune alarme à venir":fmt.format(new java.util.Date(next.optLong("at"))),18,themeInk,true));
 }
 for(String kind:new String[]{"work","pause","personal"}){JSONObject next=null;for(int i=0;i<items.length();i++){JSONObject x=items.getJSONObject(i);if(!x.optBoolean("voice")||!kind.equals(x.optString("kind"))||x.optLong("at")<=now||!ReminderReceiver.voiceAllowed(this,x))continue;if(next==null||x.optLong("at")<next.optLong("at"))next=x;}
   LinearLayout card=section(body,kind.equals("work")?"Travail":kind.equals("pause")?"Pause et reprise":"Rendez-vous personnels");full(card,text(next==null?"Aucune annonce à venir":fmt.format(new java.util.Date(next.optLong("at")))+(kind.equals("personal")?"":" · "+VoiceAnnouncement.fullPlace(next.optString("place"))),14,0xff173b5e,false));}
  }catch(Exception ignored){full(body,text("Rappels indisponibles.",14,0xffa52a2a,false));}
  full(body,text("Dernière synchronisation : "+syncState,12,0xff526a80,false));sheet("Prochains rappels","Réveils, départs et annonces enregistrés sur cet appareil",body,true,null);
 }
 private void settings(){palette(()->showReminderSettings());}
 private void showReminderSettings(){
 android.content.SharedPreferences p=ReminderReceiver.prefs(this);LinearLayout body=column();final AlertDialog[] dialog={null};final DurationField[] fields=new DurationField[7];
 Switch enabled=toggle("Activer les rappels",p.getBoolean("enabled",false));LinearLayout intro=section(body,"Rappels automatiques");full(intro,enabled);
 LinearLayout work=section(body,"Réveil et départ");Switch wakeOn=toggle("Réveil automatique · sonnerie",p.getBoolean("wakeOn",true));Switch leaveOn=toggle("Alerte de départ · son bref",p.getBoolean("leaveOn",true));
 full(work,wakeOn);full(work,field("Avant le départ du domicile",wakeLead(p),false,fields,0));space(work,5);
 full(work,leaveOn);full(work,field("Avant le début du service",p.getInt("leave",20),false,fields,1));
 full(work,text("Réveil = début du service − trajet − durée de préparation.",12,0xff64788b,false));
 TextView preview=text("",14,themeInk,true);preview.setPadding(dp(12),dp(12),dp(12),dp(12));preview.setBackground(bg(themeField,themeBorder,12));full(work,preview);
 if(nextServiceAt<=System.currentTimeMillis()){nextServiceAt=nextWorkFromSaved();}
 Runnable updatePreview=()->{
  if(nextServiceAt<=System.currentTimeMillis()){preview.setText("Prochain service : actualisez le calendrier.");return;}
  long home=nextServiceAt-fields[1].value()*60000L,alarm=home-fields[0].value()*60000L;
  java.text.SimpleDateFormat fmt=new java.text.SimpleDateFormat("dd.MM · HH:mm",java.util.Locale.FRANCE);
  preview.setText("Prochain service : "+fmt.format(new java.util.Date(nextServiceAt))+"\nDépart : "+fmt.format(new java.util.Date(home))+(leaveOn.isChecked()?"":" (alerte désactivée)")+"\nRéveil : "+(wakeOn.isChecked()?fmt.format(new java.util.Date(alarm)):"désactivé")+(enabled.isChecked()?"":"\nRappels désactivés"));
 };
 fields[0].onChanged=updatePreview;fields[1].onChanged=updatePreview;
 for(Switch sw:new Switch[]{enabled,wakeOn,leaveOn})sw.setOnCheckedChangeListener((v,checked)->updatePreview.run());
 updatePreview.run();
 if(!WakeAlarmService.fullScreenAllowed(this))full(work,action("Autoriser le réveil sur écran verrouillé",()->openSetting(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,true),false));

 LinearLayout voice=section(body,"");Switch workVoice=toggle("Annonces vocales · travail",p.getBoolean("workVoice",true));workVoice.setTextSize(16);workVoice.setTypeface(android.graphics.Typeface.DEFAULT,android.graphics.Typeface.BOLD);full(voice,workVoice);
 pairFields(voice,field("Commencer avant le service",p.getInt("firstLead",60),false,fields,2),field("Répéter toutes les",p.getInt("firstEvery",10),true,fields,3));
 DurationField after=field("Après le départ · répéter toutes les",p.getInt("lastEvery",5),true,fields,4);after.label.setMinLines(2);pair(voice,after,new View(this));full(voice,text("Un carillon bref, puis la voix indique le temps restant et le lieu de prise de service. Aucune sonnerie de réveil.",12,0xff64788b,false));
 LinearLayout pause=section(body,"Pause et reprise");Switch pauseVoice=toggle("Annonces vocales",p.getBoolean("pauseVoice",true));full(pause,pauseVoice);Switch pauseAlert=toggle("Alerte de fin de pause · son bref",p.getBoolean("pauseAlert",true));full(pause,pauseAlert);pairFields(pause,field("Avant la fin de pause",p.getInt("pause",10),false,fields,5),field("Voix · répéter toutes les",p.getInt("pauseEvery",10),true,fields,6));full(pause,text("Carillon et voix dès le début de la pause : temps restant et lieu de reprise. L’alerte de fin de pause est indépendante.",12,0xff526a80,false));
 LinearLayout personal=section(body,"Rendez-vous personnels");
 Switch personalVoice=toggle("Annonces vocales",p.getBoolean("personalVoice",true));Switch personalFloat=toggle("Minuteur flottant",p.getBoolean("personalFloating",p.getBoolean("floating",false)));full(personal,personalVoice);full(personal,personalFloat);
 DurationField[] personalField=new DurationField[2];pairFields(personal,field("Avant le rendez-vous",p.getInt("personalLead",60),false,personalField,0),field("Répéter toutes les",p.getInt("personalEvery",5),true,personalField,1));
 Switch personalCustom=toggle("Utiliser le rappel de chaque rendez-vous",p.getBoolean("personalCustomLead",false));full(personal,personalCustom);
 personalField[0].setEnabled(!personalCustom.isChecked());personalCustom.setOnCheckedChangeListener((button,checked)->personalField[0].setEnabled(!checked));
 full(personal,text("Le minuteur et la voix commencent avant le rendez-vous selon ce délai.",12,0xff526a80,false));
 LinearLayout timer=section(body,"Minuteurs");Switch floating=toggle("Minuteur flottant · service et pauses",p.getBoolean("floating",false));full(timer,floating);full(timer,text("Une fréquence de 00:00 désactive les répétitions.",12,0xff526a80,false));
 LinearLayout checks=section(body,"Vérifications");full(checks,action("Prochains rappels programmés",()->showNextReminders(),false));pair(checks,action("Tester le réveil (15 s)",()->testWake(),false),action("Tester la voix",()->VoiceAnnouncement.test(this),false));pair(checks,action("Test flottant",()->testTimer(true),false),action("Test écran verrouillé",()->testTimer(false),false));
 FloatingTimerService.settingsVisible=true;
 dialog[0]=sheet("Réglages des rappels","Durées en heures et minutes · HH:MM",body,true,()->{try{
 int a=fields[0].value(),b=fields[1].value(),c=fields[5].value(),lead=fields[2].value(),first=fields[3].value(),last=fields[4].value(),pa=fields[6].value(),pe=personalField[1].value(),pl=personalField[0].value();
 p.edit().putBoolean("enabled",enabled.isChecked()).putInt("wake",a).putBoolean("wakeBeforeDepartureV16",true).putInt("leave",b).putInt("pause",c).putBoolean("pauseAlert",pauseAlert.isChecked()).putBoolean("workVoice",workVoice.isChecked()).putBoolean("pauseVoice",pauseVoice.isChecked()).putBoolean("wakeOn",wakeOn.isChecked()).putBoolean("leaveOn",leaveOn.isChecked()).putInt("firstLead",lead).putInt("firstEvery",first).putInt("lastEvery",last).putInt("pauseEvery",pa).putInt("personalEvery",pe).putInt("personalLead",pl).putBoolean("personalCustomLead",personalCustom.isChecked()).putBoolean("personalFloating",personalFloat.isChecked()).putBoolean("personalVoice",personalVoice.isChecked()).putBoolean("floating",floating.isChecked()).apply();
 if(!wakeOn.isChecked())stopService(new Intent(this,WakeAlarmService.class));
 if(!enabled.isChecked()||(!floating.isChecked()&&!personalFloat.isChecked()))stopService(new Intent(this,FloatingTimerService.class));if(!enabled.isChecked()){stopService(new Intent(this,WakeAlarmService.class));ReminderReceiver.replace(this,new JSONArray());}paintStatus();sync();dialog[0].dismiss();Toast.makeText(this,"Réglages enregistrés",Toast.LENGTH_SHORT).show();
 }catch(Exception e){Toast.makeText(this,"Vérifiez les durées : de 00:00 à 24:00.",Toast.LENGTH_LONG).show();}});
 dialog[0].setOnDismissListener(d->FloatingTimerService.settingsVisible=false);
 }
 private long nextWorkFromSaved(){
  long next=Long.MAX_VALUE,now=System.currentTimeMillis();
  try{JSONArray a=new JSONArray(ReminderReceiver.prefs(this).getString("items","[]"));for(int i=0;i<a.length();i++){JSONObject x=a.getJSONObject(i);if(("Début du service".equals(x.optString("title"))||"Réveil".equals(x.optString("title"))||"Départ du domicile".equals(x.optString("title")))&&x.optLong("end")>now)next=Math.min(next,x.optLong("end"));}}catch(Exception ignored){}
  return next==Long.MAX_VALUE?0:next;
 }
 private void testWake(){
  if(!getSystemService(NotificationManager.class).areNotificationsEnabled()){notificationSettings();return;}
  if(!WakeAlarmService.fullScreenAllowed(this)){openSetting(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,true);return;}
  try{ReminderReceiver.scheduleWakeTest(this);Toast.makeText(this,"Test dans 15 secondes. Verrouillez le téléphone.",Toast.LENGTH_LONG).show();}
  catch(Exception e){Toast.makeText(this,"Autorisez les alarmes exactes.",Toast.LENGTH_LONG).show();if(Build.VERSION.SDK_INT>=31)openSetting(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,true);}
 }
 private int wakeLead(android.content.SharedPreferences p){int old=p.getInt("wake",80);return p.getBoolean("wakeBeforeDepartureV16",false)?old:Math.max(0,old-p.getInt("leave",20));}
 private int optionalMinutes(EditText e){return e.getText().toString().trim().isEmpty()?0:minutes(e);}
 private int minutes(EditText e){int n=Integer.parseInt(e.getText().toString());if(n<0||n>1440)throw new IllegalArgumentException();return n;}
 private void sync(){
 if(web==null||web.getUrl()==null||!trusted(Uri.parse(web.getUrl())))return;
 if(!ready&&web.getProgress()<100)return;
 if(!ReminderReceiver.prefs(this).getBoolean("enabled",false)){paintStatus();return;}
 String js="(()=>{try{return typeof window.asAndroidReminderSnapshot==='function'?JSON.stringify(window.asAndroidReminderSnapshot()):null;}catch(e){return JSON.stringify({error:String(e)});}})()";
 web.evaluateJavascript(js,value->{try{Object decoded=new JSONTokener(value).nextValue();if(!(decoded instanceof String)){syncState="Calendrier à actualiser";paintStatus();return;}JSONObject data=new JSONObject((String)decoded);if(data.has("error")){syncState="Erreur calendrier : "+data.optString("error");paintStatus();return;}if(data.optBoolean("logout")){syncState="Connexion requise";paintStatus();ReminderReceiver.replace(this,new JSONArray());stopService(new Intent(this,FloatingTimerService.class));stopService(new Intent(this,WakeAlarmService.class));return;}if(!data.optBoolean("loaded",false)){syncState="Chargement des données";paintStatus();return;}JSONArray input=data.getJSONArray("items"),out=new JSONArray();android.content.SharedPreferences p=ReminderReceiver.prefs(this);for(int i=0;i<input.length();i++){JSONObject x=input.getJSONObject(i);long t=x.getLong("t");String kind=x.getString("kind");String place=x.optString("place","");
 if(kind.equals("work")){
  int leaveMin=p.getInt("leave",20),first=p.getInt("firstLead",60);
  long split=t-leaveMin*60000L;
  if(p.getBoolean("wakeOn",true))add(out,split-wakeLead(p)*60000L,t,"Réveil",false);
  if(p.getBoolean("leaveOn",true))add(out,split,t,"Départ du domicile",false);
  addTimer(out,t-x.optInt("lead",60)*60000L,t,t,"Début du service",place,"work",x);
  if(p.getBoolean("workVoice",true)){
   long start=t-first*60000L;
   voices(out,start,t,Math.min(t,split),p.getInt("firstEvery",10),"work",place);
   voices(out,Math.max(start,split),t,t,p.getInt("lastEvery",5),"work",place);
  }
 }else if(kind.equals("pause")){
  long begin=x.getLong("start");
  addTimer(out,begin,t,x.optLong("eventAt",t),"Reprise du service",place,"pause",x);
  if(p.getBoolean("pauseAlert",true))add(out,Math.max(begin,t-p.getInt("pause",10)*60000L),t,"Fin de pause",false);
  if(p.getBoolean("pauseVoice",true))voices(out,begin,t,t,p.getInt("pauseEvery",10),"pause",place);
 }else{
  long begin=t-(p.getBoolean("personalCustomLead",false)?x.optInt("lead",60):p.getInt("personalLead",60))*60000L;
  addTimer(out,begin,t,t,"Rendez-vous personnel",x.optString("label",""),"personal",x);
  add(out,t,t,"Rendez-vous personnel",false);
  if(p.getBoolean("personalVoice",true))voices(out,begin,t,t,p.getInt("personalEvery",5),"personal","");
 }} 
 ReminderReceiver.replace(this,out);
 if(active)ReminderReceiver.catchUpVoice(this,out);
 int count=0;long now=System.currentTimeMillis();for(int k=0;k<out.length();k++)if(out.getJSONObject(k).optLong("end")>now)count++;
 syncState=count+" rappels / minuteurs synchronisés";paintStatus();
 }catch(Exception ex){syncState="Erreur de synchronisation : "+ex.getClass().getSimpleName();paintStatus();}});
 }
 private void voices(JSONArray a,long first,long end,long until,int every,String kind,String place)throws JSONException{
  if(every<=0)return;
  long step=every*60000L,now=System.currentTimeMillis();
  // Skip past announcements, bound total scheduled events, preserve the configured phase.
  long at=first;
  for(int count=0;at<until&&at<end&&count<1440;count++,at+=step){
   JSONObject o=new JSONObject();o.put("at",at);o.put("end",end);o.put("title","Annonce vocale");o.put("timer",false);o.put("voice",true);o.put("kind",kind);o.put("place",place.length()>80?place.substring(0,80):place);a.put(o);
  }
 }
 private void addTimer(JSONArray a,long at,long end,long eventAt,String title,String place,String kind,JSONObject source)throws JSONException{
  if(end<=System.currentTimeMillis())return;
  JSONObject o=new JSONObject();o.put("at",at);o.put("end",end);o.put("eventAt",eventAt);o.put("title",title);o.put("timer",true);o.put("kind",kind);o.put("place",place.length()>120?place.substring(0,120):place);if(!"personal".equals(kind)){for(String key:new String[]{"driver","vehicle","displayPlace"}){String v=source.optString(key,"").trim();if(!v.isEmpty())o.put(key,v.substring(0,Math.min(v.length(),120)));}}a.put(o);
 }
 private void add(JSONArray a,long at,long end,String title,boolean timer)throws JSONException{if(end<=System.currentTimeMillis())return;JSONObject o=new JSONObject();o.put("at",at);o.put("end",end);o.put("title",title);o.put("timer",timer);a.put(o);}
}
