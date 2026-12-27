using System;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;
using System.Reflection;
class Setup {
 [STAThread] static int Main(string[] args){
 bool test=args.Length==1&&args[0]=="--verify";
 string folder=Path.Combine(test?Application.StartupPath:Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GridNote","app-0.3.0");
 try{
 if(!test&&MessageBox.Show("安装格记 0.3.0 到以下目录并创建桌面快捷方式？\n"+folder+"\n\n升级时请先关闭格记。","格记安装",MessageBoxButtons.OKCancel)!=DialogResult.OK)return 0;
 Directory.CreateDirectory(folder);
 using(var z=new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip"))){
 foreach(var f in z.Entries){
 var dest=Path.GetFullPath(Path.Combine(folder,f.FullName));
 if(!dest.StartsWith(folder+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException();
 Directory.CreateDirectory(Path.GetDirectoryName(dest));
 if(f.Name.Length!=0)f.ExtractToFile(dest,true);
 }}
 if(test)return 0;
 dynamic sh=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
 dynamic link=sh.CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"格记 GridNote.lnk"));
 link.TargetPath=Path.Combine(folder,"GridNote.exe");link.WorkingDirectory=folder;link.Save();
 MessageBox.Show("安装完成。双击桌面上的「格记 GridNote」开始记录。","格记");return 0;
 }catch(Exception e){if(!test)MessageBox.Show("安装未完成，请尝试使用便携版。\n"+e.Message);return 1;}
 }
}

