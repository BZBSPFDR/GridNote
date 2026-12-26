$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot\.."
$env:JAVA_HOME='D:\AI\AndroidVM\jdk'
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
$jar='D:\AI\AndroidVM\sdk\platforms\android-35\android.jar'
if(!(Test-Path $jar)){$jar='D:\AI\AndroidVM\sdk\platforms\android-36\android.jar'}
$b="$pwd\android-15"
function Assert-Build {if($LASTEXITCODE){throw "build failed $LASTEXITCODE"}}
New-Item -ItemType Directory -Force pc,classes,pc/web |Out-Null
Copy-Item lib/net462/Microsoft.Web.WebView2.Core.dll,lib/net462/Microsoft.Web.WebView2.WinForms.dll,runtimes/win-x64/native/WebView2Loader.dll,LICENSE.txt,NOTICE.txt pc
Copy-Item src/web/* pc/web
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /win32icon:src/icon.ico /out:pc/GridNote.exe /r:pc/Microsoft.Web.WebView2.Core.dll /r:pc/Microsoft.Web.WebView2.WinForms.dll src\Desktop.cs
Assert-Build
& "$b\aapt.exe" package -f -M src/AndroidManifest.xml -S src/res -A src/web -I $jar -F temp.apk
Assert-Build
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$jar;$b\core-lambda-stubs.jar" -d classes src/Main.java
Assert-Build
$files=(Get-ChildItem classes -Recurse -Filter *.class).FullName
java -cp "$b/lib/d8.jar" com.android.tools.r8.D8 --lib $jar --min-api 26 --output . $files
Assert-Build
& "$b\aapt.exe" add temp.apk classes.dex
Assert-Build
& "$b\zipalign.exe" -f 4 temp.apk aligned.apk
Assert-Build
$env:GN_PASS=Get-Content private/password -Raw
java -jar "$b/lib/apksigner.jar" sign --ks private/gridnote.jks --ks-pass env:GN_PASS --out GridNote.apk aligned.apk
Assert-Build
java -jar "$b/lib/apksigner.jar" verify --verbose GridNote.apk
Assert-Build
Remove-Item Env:\GN_PASS

Compress-Archive -Path pc/* -DestinationPath GridNote-Windows.zip -Force
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /win32icon:src/icon.ico /out:GridNote-Setup.exe /resource:GridNote-Windows.zip,app.zip /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll src\Setup.cs
Assert-Build
