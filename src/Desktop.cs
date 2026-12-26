using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Concurrent;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
class Desk:Form {
 WebView2 w=new WebView2();
 TcpListener listener;
 SemaphoreSlim slots=new SemaphoreSlim(4);
 ConcurrentDictionary<string,TaskCompletionSource<string>> pending=new ConcurrentDictionary<string,TaskCompletionSource<string>>();
 [STAThread] static void Main(){
 using(var m=new Mutex(false,"Local\\GridNotePersonalV1")){
 bool owned=false;try{owned=m.WaitOne(0);}catch(AbandonedMutexException){owned=true;} if(!owned){MessageBox.Show("格记已打开，请查看任务栏。");return;}
 Application.EnableVisualStyles();Application.Run(new Desk());GC.KeepAlive(m);}
 }
 public Desk(){
 Text="格记   GridNote";Width=1210;Height=840;MinimumSize=new System.Drawing.Size(420,540);StartPosition=FormStartPosition.CenterScreen;
 Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
 Controls.Add(w);w.Dock=DockStyle.Fill;Load+=Init;
 FormClosed+=delegate{if(listener!=null)listener.Stop();};
 }
 async void Init(object s,EventArgs e){
 try{
 var home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GridNote","Profile");
 var env=await CoreWebView2Environment.CreateAsync(null,home);
 await w.EnsureCoreWebView2Async(env);
 var c=w.CoreWebView2;
 c.SetVirtualHostNameToFolderMapping("gridnote.invalid",Path.Combine(Application.StartupPath,"web"),CoreWebView2HostResourceAccessKind.Deny);
 string page="https://gridnote.invalid/index.html";
 c.NavigationStarting+=(o,a)=>{a.Cancel=a.Uri!=page;};
 c.NewWindowRequested+=(o,a)=>{a.Handled=true;};
 c.WebMessageReceived+=(o,a)=>{
 if(a.Source!=page)return;
 var v=a.TryGetWebMessageAsString();
 if(v=="start"){StartServer();return;}
 if(v=="stop"){if(listener!=null)listener.Stop();listener=null;return;}
 var x=v.Split('|');TaskCompletionSource<string> t;
 if(x.Length==2&&pending.TryGetValue(x[0],out t))t.TrySetResult(x[1]);
 };
 c.Navigate(page);
 }catch(Exception ex){MessageBox.Show("请确认已安装 Edge WebView2 运行时。\n"+ex.Message);Close();}
 }
 async void StartServer(){
 if(listener!=null)return;
 var l=new TcpListener(IPAddress.Any,43861);
 listener=l;try{l.Start(8);
 w.CoreWebView2.PostWebMessageAsString("ip|"+string.Join(" / ",Dns.GetHostAddresses(Dns.GetHostName()).Where(a=>a.AddressFamily==AddressFamily.InterNetwork).Select(a=>a.ToString())));
 while(l==listener){var client=await l.AcceptTcpClientAsync();if(slots.Wait(0)){RunClient(client);}else client.Close();}
 }catch{if(listener!=l)return;listener=null;l.Stop();if(!IsDisposed)w.CoreWebView2.PostWebMessageAsString("fail|");}
 }
 void RunClient(TcpClient client){Task.Run(()=>Serve(client));}
 async Task Serve(TcpClient c){
 string id=Guid.NewGuid().ToString("N");
 try{using(c){c.ReceiveTimeout=10000;c.SendTimeout=10000;
 using(var stream=c.GetStream()){
 var head=new StringBuilder();
 while(head.Length<8192){int a=stream.ReadByte();if(a<0)return;head.Append((char)a);if(a==10&&head.ToString().EndsWith("\r\n\r\n"))break;}
 string[] h=head.ToString().Split('\n');if(!h[0].StartsWith("POST /grid HTTP/1."))return;
 int n=int.Parse(h.Single(v=>v.StartsWith("Content-Length:",StringComparison.OrdinalIgnoreCase)).Substring(15));
 if(n<40||n>16777216)return;
 byte[] b=new byte[n];for(int i=0;i<n;){int z=stream.Read(b,i,n-i);if(z<1)return;i+=z;}
 string body=Encoding.ASCII.GetString(b);
 if(body.Any(ch=>!char.IsLetterOrDigit(ch)&&"+/=".IndexOf(ch)<0))return;
 var t=new TaskCompletionSource<string>();pending[id]=t;
 BeginInvoke(new Action(()=>w.CoreWebView2.PostWebMessageAsString(id+"|"+body)));
 if(await Task.WhenAny(t.Task,Task.Delay(15000))!=t.Task)return;
 var result=t.Task.Result;
 var bytes=Encoding.ASCII.GetBytes("HTTP/1.1 "+(result==""?"403 Forbidden":"200 OK")+"\r\nConnection: close\r\nContent-Length: "+result.Length+"\r\n\r\n"+result);
 stream.Write(bytes,0,bytes.Length);
 }}}
 catch{}finally{TaskCompletionSource<string> old;pending.TryRemove(id,out old);slots.Release();}
 }
}

